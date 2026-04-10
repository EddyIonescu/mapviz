import initSqlJs, { Database } from 'sql.js';
import { VehicleSnapshot, IconType } from './types';

// sql.js WASM URL - loaded from CDN
const SQL_WASM_URL = 'https://sql.js.org/dist/sql-wasm.wasm';

let dbPromiseCache: Promise<Database> | null = null;
let currentDbUrl: string | null = null;

/**
 * Load a GTFS SQLite database from a URL.
 */
export async function loadGtfsDb(url: string): Promise<Database> {
  if (dbPromiseCache && currentDbUrl === url) return dbPromiseCache;
  currentDbUrl = url;

  dbPromiseCache = (async () => {
    const [SQL, response] = await Promise.all([
      initSqlJs({ locateFile: () => SQL_WASM_URL }),
      fetch(url),
    ]);
    if (!response.ok) throw new Error(`Failed to fetch GTFS DB: ${response.status}`);
    const buf = await response.arrayBuffer();
    return new SQL.Database(new Uint8Array(buf));
  })();

  return dbPromiseCache;
}

interface ShapePoint {
  lat: number;
  lon: number;
  cumDist: number; // cumulative distance in meters from shape start
}

interface ShapeData {
  points: ShapePoint[];
  totalLength: number;
}

const shapeCache = new Map<string, ShapeData>();

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function getShape(db: Database, shapeId: string): ShapeData {
  const cached = shapeCache.get(shapeId);
  if (cached) return cached;

  const rows = db.exec(
    `SELECT shape_pt_lat, shape_pt_lon FROM shapes WHERE shape_id = ? ORDER BY CAST(shape_pt_sequence AS INTEGER)`,
    [shapeId],
  );

  if (!rows.length || !rows[0].values.length) {
    const empty = { points: [], totalLength: 0 };
    shapeCache.set(shapeId, empty);
    return empty;
  }

  const points: ShapePoint[] = [];
  let cumDist = 0;

  for (let i = 0; i < rows[0].values.length; i++) {
    const lat = Number(rows[0].values[i][0]);
    const lon = Number(rows[0].values[i][1]);
    if (i > 0) {
      cumDist += haversine(points[i - 1].lat, points[i - 1].lon, lat, lon);
    }
    points.push({ lat, lon, cumDist });
  }

  const totalLength = cumDist;
  const data = { points, totalLength };
  shapeCache.set(shapeId, data);
  return data;
}

/**
 * Interpolate a position along a shape at a given normalized fraction (0-1).
 */
function interpolateOnShape(
  shape: ShapeData,
  fraction: number,
): { lat: number; lon: number; heading: number } | null {
  if (shape.points.length < 2 || shape.totalLength === 0) return null;

  const targetDist = fraction * shape.totalLength;

  for (let i = 0; i < shape.points.length - 1; i++) {
    const p1 = shape.points[i];
    const p2 = shape.points[i + 1];
    if (p2.cumDist >= targetDist) {
      const segLen = p2.cumDist - p1.cumDist;
      const frac = segLen > 0 ? (targetDist - p1.cumDist) / segLen : 0;
      const lat = p1.lat + (p2.lat - p1.lat) * frac;
      const lon = p1.lon + (p2.lon - p1.lon) * frac;

      // Compute heading
      const dLon = ((p2.lon - p1.lon) * Math.PI) / 180;
      const lat1r = (p1.lat * Math.PI) / 180;
      const lat2r = (p2.lat * Math.PI) / 180;
      const y = Math.sin(dLon) * Math.cos(lat2r);
      const x = Math.cos(lat1r) * Math.sin(lat2r) - Math.sin(lat1r) * Math.cos(lat2r) * Math.cos(dLon);
      const heading = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

      return { lat, lon, heading };
    }
  }

  // Past end
  const last = shape.points[shape.points.length - 1];
  return { lat: last.lat, lon: last.lon, heading: 0 };
}

function hhmmssToSeconds(time: string): number {
  const parts = time.split(':');
  return parseInt(parts[0]) * 3600 + parseInt(parts[1]) * 60 + parseInt(parts[2] || '0');
}

function padTime(time: string): string {
  return time.length === 7 ? '0' + time : time;
}

interface ClosestStopTime {
  trip_id: string;
  arrival_time: string;
  departure_time: string;
  stop_id: string;
  stop_sequence: number;
  shape_dist_traveled: number | null;
  source: '0before' | '1after';
}

/**
 * Get all scheduled vehicle positions for a given date/time.
 * This replicates orion's getScheduledVehicleLocations logic.
 */
export function getScheduledPositions(
  db: Database,
  dateYYYYMMDD: string,
  timeOfDaySecs: number,
  _liveVids: Set<string>,
  liveTripIds: Set<string>,
  liveBlockIds: Set<string>,
): VehicleSnapshot[] {
 try {
  const dayOfWeek = getDayOfWeek(dateYYYYMMDD);

  // Get calendar exceptions for this date
  const exRows = db.exec(
    `SELECT service_id, exception_type FROM calendar_dates WHERE date = ?`,
    [dateYYYYMMDD.replace(/-/g, '')],
  );
  const enabled: string[] = [];
  const disabled: string[] = [];
  if (exRows.length) {
    for (const row of exRows[0].values) {
      if (String(row[1]) === '1') enabled.push(String(row[0]));
      else if (String(row[1]) === '2') disabled.push(String(row[0]));
    }
  }

  // Check if calendar table has data
  const calCount = db.exec('SELECT COUNT(*) FROM calendar');
  const hasCalendar = calCount.length > 0 && Number(calCount[0].values[0][0]) > 0;

  // Build trip filter
  let tripFilter: string;
  if (hasCalendar) {
    const disabledFilter = disabled.length
      ? `t.service_id NOT IN (${disabled.map(s => `'${s}'`).join(',')})`
      : '1=1';
    const dayFilter = `(c.${dayOfWeek} = 1 AND c.start_date <= '${dateYYYYMMDD.replace(/-/g, '')}' AND c.end_date >= '${dateYYYYMMDD.replace(/-/g, '')}')`;
    const enabledFilter = enabled.length
      ? `t.service_id IN (${enabled.map(s => `'${s}'`).join(',')})`
      : '1=0';
    tripFilter = `(${disabledFilter} AND (${dayFilter} OR ${enabledFilter}))`;
  } else {
    // No calendar - use calendar_dates only
    if (enabled.length) {
      tripFilter = `t.service_id IN (${enabled.map(s => `'${s}'`).join(',')})`;
    } else {
      tripFilter = `t.service_id IS NULL`;
    }
  }

  const timeOfDay = secsToHHMMSS(timeOfDaySecs);
  const timeBefore = secsToHHMMSS(timeOfDaySecs - 120 * 60);
  const timeAfter = secsToHHMMSS(timeOfDaySecs + 120 * 60);

  const pad = (col: string) => `CASE WHEN LENGTH(${col}) = 7 THEN '0' || ${col} ELSE ${col} END`;

  const query = `
WITH eligible_trips AS (
  SELECT DISTINCT t.trip_id
  FROM trips t
    LEFT JOIN calendar c ON t.service_id = c.service_id
  WHERE ${tripFilter}
),

after_stops AS (
  SELECT ROWID, trip_id, stop_id, MIN(${pad('arrival_time')}) AS first_stop_after
  FROM stop_times
  WHERE ${pad('arrival_time')} >= '${timeOfDay}'
    AND ${pad('arrival_time')} <= '${timeAfter}'
    AND trip_id IN (SELECT trip_id FROM eligible_trips)
  GROUP BY trip_id
),

before_stops AS (
  SELECT ROWID, trip_id, MAX(${pad('departure_time')}) AS first_stop_before
  FROM stop_times
  WHERE ${pad('departure_time')} <= '${timeOfDay}'
    AND ${pad('departure_time')} >= '${timeBefore}'
    AND trip_id IN (SELECT trip_id FROM eligible_trips)
  GROUP BY trip_id
)

SELECT * FROM (
  SELECT stop_times.trip_id, stop_times.arrival_time, stop_times.departure_time, stop_times.stop_id, stop_times.stop_sequence, stop_times.shape_dist_traveled, '1after' as source
  FROM stop_times
  INNER JOIN after_stops ON stop_times.ROWID = after_stops.ROWID

  UNION

  SELECT stop_times.trip_id, stop_times.arrival_time, stop_times.departure_time, stop_times.stop_id, stop_times.stop_sequence, stop_times.shape_dist_traveled, '0before' as source
  FROM stop_times
  INNER JOIN before_stops ON stop_times.ROWID = before_stops.ROWID
) combined
ORDER BY combined.trip_id, combined.source;
`;

  let closestStopTimes: ClosestStopTime[];
  const tripMeta = new Map<string, { shape_id: string; route_id: string; trip_headsign: string; block_id: string | null }>();
  const stopLocations = new Map<string, [number, number]>();

  const result = db.exec(query);
  if (!result.length) return [];
  closestStopTimes = result[0].values.map(row => ({
    trip_id: String(row[0]),
    arrival_time: padTime(String(row[1])),
    departure_time: padTime(String(row[2])),
    stop_id: String(row[3]),
    stop_sequence: Number(row[4]),
    shape_dist_traveled: row[5] != null ? Number(row[5]) : null,
    source: String(row[6]) as '0before' | '1after',
  }));

  // Get trip metadata
  const tripIds = [...new Set(closestStopTimes.map(s => s.trip_id))];
  if (tripIds.length) {
    const tripResult = db.exec(
      `SELECT trip_id, shape_id, route_id, trip_headsign, block_id FROM trips WHERE trip_id IN (${tripIds.map(s => `'${s}'`).join(',')})`,
    );
    if (tripResult.length) {
      for (const row of tripResult[0].values as any[]) {
        tripMeta.set(String(row[0]), {
          shape_id: String(row[1]),
          route_id: String(row[2]),
          trip_headsign: String(row[3] || ''),
          block_id: row[4] != null ? String(row[4]) : null,
        });
      }
    }
  }

  // Build stop location cache
  const stopIds = [...new Set(closestStopTimes.map(s => s.stop_id))];
  if (stopIds.length) {
    const stopResult = db.exec(
      `SELECT stop_id, stop_lat, stop_lon FROM stops WHERE stop_id IN (${stopIds.map(s => `'${s}'`).join(',')})`,
    );
    if (stopResult.length) {
      for (const row of stopResult[0].values) {
        stopLocations.set(String(row[0]), [Number(row[1]), Number(row[2])]);
      }
    }
  }

  // Parse stop time pairs per trip: running (both), ended (before-only), not-started (after-only)
  type StopTimePair = { before: ClosestStopTime | null; after: ClosestStopTime | null; trip_id: string };
  const allPairs: StopTimePair[] = [];
  let i = 0;
  while (i < closestStopTimes.length) {
    const cur = closestStopTimes[i];
    const next = i + 1 < closestStopTimes.length ? closestStopTimes[i + 1] : null;

    if (next && cur.source === '0before' && next.source === '1after' && cur.trip_id === next.trip_id) {
      allPairs.push({ before: cur, after: next, trip_id: cur.trip_id });
      i += 2;
    } else {
      if (cur.source === '0before') allPairs.push({ before: cur, after: null, trip_id: cur.trip_id });
      else allPairs.push({ before: null, after: cur, trip_id: cur.trip_id });
      i += 1;
    }
  }

  // Deduplicate: one trip per block, preferring running > not-started > ended
  const bestByBlock = new Map<string, StopTimePair>();
  for (const pair of allPairs) {
    const meta = tripMeta.get(pair.trip_id);
    const blockId = meta?.block_id;
    if (!blockId) continue;

    const isRunning = pair.before !== null && pair.after !== null;
    const isNotStarted = pair.before === null && pair.after !== null;

    const existing = bestByBlock.get(blockId);
    if (!existing) {
      bestByBlock.set(blockId, pair);
    } else {
      const existingRunning = existing.before !== null && existing.after !== null;
      const existingNotStarted = existing.before === null && existing.after !== null;

      // Prefer running over not-started over ended
      if (isRunning && !existingRunning) {
        bestByBlock.set(blockId, pair);
      } else if (isRunning && existingRunning) {
        // Both running: keep the one with before closest to current time
        const existingGap = timeOfDaySecs - hhmmssToSeconds(existing.before!.departure_time);
        const newGap = timeOfDaySecs - hhmmssToSeconds(pair.before!.departure_time);
        if (newGap >= 0 && (existingGap < 0 || newGap < existingGap)) {
          bestByBlock.set(blockId, pair);
        }
      } else if (isNotStarted && !existingRunning && !existingNotStarted) {
        bestByBlock.set(blockId, pair);
      } else if (isNotStarted && existingNotStarted) {
        // Both not-started: keep the one starting soonest
        const existingStart = hhmmssToSeconds(existing.after!.arrival_time);
        const newStart = hhmmssToSeconds(pair.after!.arrival_time);
        if (newStart < existingStart) {
          bestByBlock.set(blockId, pair);
        }
      }
    }
  }
  const dedupedPairs = [...bestByBlock.values()];

  // Interpolate positions
  const snapshots: VehicleSnapshot[] = [];

  for (const pair of dedupedPairs) {
    const { before, after, trip_id } = pair;
    const meta = tripMeta.get(trip_id);
    if (!meta) continue;

    let lat: number | undefined, lon: number | undefined, heading = 0;
    let distanceAlongRoute = 0;
    let scheduledStatus: 'running' | 'not-started' | 'ended' = 'running';

    if (before && after) {
      // Running: interpolate between before and after stops along shape
      const shape = getShape(db, meta.shape_id);

      if (
        shape.points.length >= 2 &&
        before.shape_dist_traveled != null &&
        after.shape_dist_traveled != null
      ) {
        const timeDiff = hhmmssToSeconds(after.arrival_time) - hhmmssToSeconds(before.departure_time);
        const currentDiff = timeOfDaySecs - hhmmssToSeconds(before.departure_time);
        const frac = timeDiff > 0 ? Math.max(0, Math.min(1, currentDiff / timeDiff)) : 0;

        const distFrac =
          before.shape_dist_traveled + frac * (after.shape_dist_traveled - before.shape_dist_traveled);
        distanceAlongRoute = distFrac * shape.totalLength;

        const pos = interpolateOnShape(shape, distFrac);
        if (pos) { lat = pos.lat; lon = pos.lon; heading = pos.heading; }
      }
      if (lat === undefined) {
        // Fallback: linear interpolation between stop locations
        const bLoc = stopLocations.get(before.stop_id);
        const aLoc = stopLocations.get(after.stop_id);
        if (!bLoc || !aLoc) continue;
        const timeDiff = hhmmssToSeconds(after.arrival_time) - hhmmssToSeconds(before.departure_time);
        const currentDiff = timeOfDaySecs - hhmmssToSeconds(before.departure_time);
        const frac = timeDiff > 0 ? Math.max(0, Math.min(1, currentDiff / timeDiff)) : 0;
        lat = bLoc[0] + frac * (aLoc[0] - bLoc[0]);
        lon = bLoc[1] + frac * (aLoc[1] - bLoc[1]);
        heading = ((Math.atan2(aLoc[1] - bLoc[1], aLoc[0] - bLoc[0]) * 180) / Math.PI + 360) % 360;
      }
    } else if (after && !before) {
      // Not started: place at first stop
      scheduledStatus = 'not-started';
      const loc = stopLocations.get(after.stop_id);
      if (!loc) continue;
      lat = loc[0];
      lon = loc[1];
    } else if (before && !after) {
      // Ended: place at last stop
      scheduledStatus = 'ended';
      const loc = stopLocations.get(before.stop_id);
      if (!loc) continue;
      lat = loc[0];
      lon = loc[1];
    } else {
      continue;
    }

    // Match like orion: first by tripId, then by blockId
    const hasLiveMatch = liveTripIds.has(trip_id) ||
      (meta.block_id != null && liveBlockIds.has(meta.block_id));

    // Orion excludes not-running trips that have no live match
    if (scheduledStatus !== 'running' && !hasLiveMatch) continue;

    const iconType: IconType = hasLiveMatch ? 'cursor-dashed-gray' : 'cursor-dashed-blue';

    const stopTime = before || after!;
    snapshots.push({
      rid: meta.route_id,
      vid: hasLiveMatch ? '' : 'No GTFS-RT vehicle',
      lat: lat!,
      lon: lon!,
      heading,
      tripId: trip_id,
      stopIndex: stopTime.stop_sequence,
      secsSinceReport: 0,
      server_time: 0,
      scheduledDistanceAlongRoute: distanceAlongRoute,
      actualDistanceAlongRoute: -1,
      hasStartedTrip: scheduledStatus === 'running' ? 1 : 0,
      blockId: meta.block_id,
      label: meta.trip_headsign,
      status: '2.0',
      iconType,
      source: 'scheduled',
      delaySecs: null,
    });
  }

  return snapshots;
 } catch (e) {
  console.error('getScheduledPositions error:', e);
  return [];
 }
}

function getDayOfWeek(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][d.getDay()];
}

function secsToHHMMSS(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function clearShapeCache() {
  shapeCache.clear();
}
