import { VehicleEvent, VehicleSnapshot, IconType, VehicleStatus } from './types';
import { AgencyConfig } from './types';
import { fixVehicleDelayCalc } from './fixVehicleDelayCalc';

/**
 * Pre-sort events by server_time for efficient binary-search based lookups.
 */
export function buildTimeIndex(events: VehicleEvent[]): VehicleEvent[] {
  const sorted = [...events];
  sorted.sort((a, b) => a.server_time - b.server_time);
  return sorted;
}

/**
 * Binary search: find index of first event with server_time >= target.
 */
function lowerBound(sorted: VehicleEvent[], target: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid].server_time < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Estimate delay in seconds. Delegates to fixVehicleDelayCalc (stub for candidate improvement).
 */
export function estimateDelaySecs(event: VehicleEvent | VehicleSnapshot): number | null {
  return fixVehicleDelayCalc(event);
}

/**
 * Given a timestamp, find the latest event per vehicle within a time window.
 * Returns live vehicle snapshots only. Scheduled positions come from GTFS DB separately.
 */
export function getVehicleSnapshots(
  sortedEvents: VehicleEvent[],
  timestamp: number,
  agencyConfig: AgencyConfig,
  windowMs: number = 15 * 60 * 1000,
): VehicleSnapshot[] {
  const latestByVid = new Map<string, VehicleEvent>();

  const windowStart = timestamp - windowMs;
  const startIdx = lowerBound(sortedEvents, windowStart);

  for (let i = startIdx; i < sortedEvents.length; i++) {
    const event = sortedEvents[i];
    if (event.server_time > timestamp) break;

    const existing = latestByVid.get(event.vid);
    if (!existing || event.server_time > existing.server_time) {
      latestByVid.set(event.vid, event);
    }
  }

  const snapshots: VehicleSnapshot[] = [];

  for (const event of latestByVid.values()) {
    const delaySecs = estimateDelaySecs(event);
    const iconType = classifyVehicle(event, agencyConfig, delaySecs);

    snapshots.push({
      rid: event.rid,
      vid: event.vid,
      lat: event.lat,
      lon: event.lon,
      heading: event.heading,
      tripId: event.tripId,
      stopIndex: event.stopIndex,
      secsSinceReport: event.secsSinceReport,
      server_time: event.server_time,
      scheduledDistanceAlongRoute: event.scheduledDistanceAlongRoute,
      actualDistanceAlongRoute: event.actualDistanceAlongRoute,
      hasStartedTrip: event.hasStartedTrip,
      blockId: event.blockId,
      label: event.label,
      status: event.status,
      iconType,
      source: 'live',
      delaySecs,
    });
  }

  return snapshots;
}

/**
 * Classify a vehicle event into an icon type based on delay.
 */
function classifyVehicle(
  event: VehicleEvent,
  agencyConfig: AgencyConfig,
  delaySecs: number | null,
): IconType {
  const isUnassigned = event.rid === event.agency_id || event.rid === '';

  if (isUnassigned) {
    return 'cursor-gray';
  }

  // Not started yet (deadheading to terminal / between trips) - on time
  if (event.hasStartedTrip === 0) {
    return 'cursor-green';
  }

  if (delaySecs === null) {
    return 'cursor-gray';
  }

  // Vehicle near start of trip - don't mark early, assume on time
  if (event.scheduledDistanceAlongRoute > 0 && event.scheduledDistanceAlongRoute < 500 && delaySecs < 0) {
    return 'cursor-green';
  }


  const delayMins = delaySecs / 60;

  if (delayMins > agencyConfig.lateTolerance) {
    return 'cursor-yellow'; // late
  } else if (delayMins < -agencyConfig.earlyTolerance) {
    return 'cursor-red'; // early
  } else {
    return 'cursor-green'; // on time
  }
}

/**
 * Get the status category for a vehicle snapshot.
 */
export function getVehicleStatus(snapshot: VehicleSnapshot): VehicleStatus {
  switch (snapshot.iconType) {
    case 'cursor-red':
      return 'early';
    case 'cursor-yellow':
      return 'late';
    case 'cursor-green':
      return 'onTime';
    case 'cursor-dashed-blue':
      return 'missing';
    case 'cursor-gray':
    case 'cursor-dashed-gray':
      return 'unscheduled';
    default:
      return 'unscheduled';
  }
}

/**
 * Format delay in a human-readable way, matching trips-viewer BusDetails style.
 */
export function formatDelay(snapshot: VehicleSnapshot): string {
  const secs = snapshot.delaySecs;
  if (secs === null || secs === undefined) return '--';

  const absMins = Math.floor(Math.abs(secs / 60));

  if (secs / 60 > 5) {
    return `${absMins}m late`;
  } else if (secs / 60 < -3) {
    return `${absMins}m early`;
  } else {
    return 'On time';
  }
}

/**
 * Get colored status text JSX-compatible data for a delay value.
 */
export function getDelayDisplay(delaySecs: number | null | undefined): {
  text: string;
  color: string;
} {
  if (delaySecs === null || delaySecs === undefined) {
    return { text: 'Unknown', color: '#1d2164' };
  }

  const mins = delaySecs / 60;
  const absMins = Math.floor(Math.abs(mins));

  if (mins > 5) {
    return { text: `Delayed ${absMins} mins`, color: '#eb8034' };
  } else if (mins < -3) {
    return { text: `Early ${absMins} mins`, color: 'red' };
  } else {
    return { text: 'On time', color: 'green' };
  }
}
