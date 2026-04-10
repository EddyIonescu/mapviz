import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Map, { Source, Layer } from 'react-map-gl';
import maplibregl from 'maplibre-gl';
import { IconLayer, ScatterplotLayer } from '@deck.gl/layers/typed';
import { MapViewState } from '@deck.gl/core/typed';
import DeckGL from '@deck.gl/react/typed';
import type { Database } from 'sql.js';
import type { FeatureCollection, LineString } from 'geojson';
import axios from 'axios';

import { AgencyConfig, VehicleEvent, VehicleSnapshot, RouteFeature } from '../types';
import { loadParquetData } from '../parquetLoader';
import { getVehicleSnapshots, buildTimeIndex } from '../vehicleProcessor';
import { fixVehicleTripAssignment } from '../fixVehicleTripAssignment';
import { fixVehicleBlockAssignment } from '../fixVehicleBlockAssignment';
import { loadGtfsDb, getScheduledPositions, clearShapeCache } from '../scheduledPositions';

import BusLegend from './BusLegend';
import VehicleStatusDistribution from './VehicleStatusDistribution';
import BusBox from './BusBox';
import TimeSlider from './TimeSlider';
import BusDetailsPopup from './BusDetailsPopup';
import VehicleFilter from './VehicleFilter';

import BusGreen from '../assets/cursor-green.png';
import BusYellow from '../assets/cursor-yellow.png';
import BusRed from '../assets/cursor-red.png';
import BusGray from '../assets/cursor-gray-1.png';
import BusDashedBlue from '../assets/cursor-dashed-blue.png';
import BusDashedGray from '../assets/cursor-dashed-gray.png';

const ICON_MAP: Record<string, string> = {
  'cursor-green': BusGreen,
  'cursor-yellow': BusYellow,
  'cursor-red': BusRed,
  'cursor-gray': BusGray,
  'cursor-dashed-blue': BusDashedBlue,
  'cursor-dashed-gray': BusDashedGray,
};

const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

interface Props {
  agencyId: string;
  agencyConfig: AgencyConfig;
}

const PlaybackMap: React.FC<Props> = ({ agencyId, agencyConfig }) => {
  const [events, setEvents] = useState<VehicleEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [minTime, setMinTime] = useState(0);
  const [maxTime, setMaxTime] = useState(0);
  const [routeGeoJSON, setRouteGeoJSON] = useState<FeatureCollection<LineString, RouteFeature> | null>(null);
  const [gtfsDb, setGtfsDb] = useState<Database | null>(null);
  const [hoveredVehicle, setHoveredVehicle] = useState<VehicleSnapshot | null>(null);
  const [showScheduled, setShowScheduled] = useState(true);
  const [showRealTime, setShowRealTime] = useState(true);
  const [serverDate, setServerDate] = useState<string>('');
  const [selectedVehicleIDs, setSelectedVehicleIDs] = useState<string[]>([]);

  const [viewState, setViewState] = useState<MapViewState>({
    longitude: agencyConfig.defaultLon,
    latitude: agencyConfig.defaultLat,
    zoom: agencyConfig.defaultZoom,
  });

  const hoveredRef = useRef<VehicleSnapshot | null>(null);

  // Load parquet data
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setEvents([]);
    setRouteGeoJSON(null);
    setGtfsDb(null);
    setServerDate('');
    clearShapeCache();

    loadParquetData(`/${agencyConfig.parquetFile}`)
      .then(rawEvents => {
        if (cancelled) return;
        // Apply block assignment (for agencies like brockton without GTFS-RT blocks)
        const withBlocks = fixVehicleBlockAssignment(rawEvents, null, agencyId);
        // Apply trip reassignment (for vehicles with suspiciously large delays)
        const withTrips = fixVehicleTripAssignment(withBlocks, null, agencyId);
        const sorted = buildTimeIndex(withTrips);
        setEvents(sorted);

        if (sorted.length > 0) {
          let min = Infinity, max = -Infinity;
          for (const e of sorted) {
            if (e.server_time < min) min = e.server_time;
            if (e.server_time > max) max = e.server_time;
          }
          setMinTime(min);
          setMaxTime(max);
          setCurrentTime(min + (max - min) * 0.25);
          setServerDate(sorted[Math.floor(sorted.length / 2)].server_date);
        }
        setLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        console.error('Failed to load parquet:', err);
        setError(`Failed to load data for ${agencyConfig.longName}. Parquet file may not exist.`);
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [agencyId, agencyConfig.parquetFile]);

  // Load GTFS SQLite DB
  useEffect(() => {
    if (!serverDate) return;
    loadGtfsDb(`/${agencyConfig.gtfsDbFile}`)
      .then(db => {
        setGtfsDb(db);
      })
      .catch(() => {});
  }, [agencyConfig.gtfsDbFile, serverDate]);

  // Fetch route shapes from api.transify.ca
  useEffect(() => {
    if (!serverDate) return;
    axios
      .get<FeatureCollection<LineString, RouteFeature>>(
        `https://api.transify.ca/api/routes?agency=${agencyId}&date=${serverDate}`,
      )
      .then(res => setRouteGeoJSON(res.data))
      .catch(() => {});
  }, [agencyId, serverDate]);

  // Get live vehicle snapshots at current time
  const liveSnapshots = useMemo(() => {
    if (events.length === 0) return [];
    return getVehicleSnapshots(events, currentTime, agencyConfig);
  }, [events, currentTime, agencyConfig]);

  // Get scheduled vehicle positions from GTFS DB
  const scheduledSnapshots = useMemo(() => {
    if (!gtfsDb || !serverDate) return [];

    // Convert epoch ms to local time-of-day in the agency timezone
    const localParts = new Intl.DateTimeFormat('en-US', {
      timeZone: agencyConfig.timezone,
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      hour12: false,
    }).formatToParts(new Date(currentTime));
    const h = Number(localParts.find(p => p.type === 'hour')?.value ?? 0);
    const m = Number(localParts.find(p => p.type === 'minute')?.value ?? 0);
    const s = Number(localParts.find(p => p.type === 'second')?.value ?? 0);
    const timeOfDaySecs = h * 3600 + m * 60 + s;

    const dateStr = serverDate;

    // Build sets for matching - tripId, blockId, and vid (like orion's joinVehicleLocations)
    const liveTripIds = new Set<string>();
    const liveBlockIds = new Set<string>();
    for (const snap of liveSnapshots) {
      liveTripIds.add(snap.tripId);
    }
    // Get blockIds from live vehicles - must match the same 15-min window used for snapshots
    const windowStart = currentTime - 15 * 60 * 1000;
    for (const ev of events) {
      if (ev.server_time > currentTime) break;
      if (ev.server_time >= windowStart && ev.blockId) {
        liveBlockIds.add(ev.blockId);
      }
    }
    const liveVids = new Set(liveSnapshots.map(snap => snap.vid));

    const scheduled = getScheduledPositions(gtfsDb, dateStr, timeOfDaySecs, liveVids, liveTripIds, liveBlockIds);

    for (const sc of scheduled) {
      if (sc.iconType === 'cursor-dashed-gray') {
        const liveMatch = liveSnapshots.find(l => l.tripId === sc.tripId) ||
          (sc.blockId ? liveSnapshots.find(l => l.blockId === sc.blockId) : undefined);
        if (liveMatch) {
          sc.vid = liveMatch.vid;
          sc.delaySecs = liveMatch.delaySecs;
        }
      }
    }

    return scheduled;
  }, [gtfsDb, currentTime, serverDate, liveSnapshots]);

  // Fix gray/unscheduled live vehicles that have a block match to a scheduled trip.
  // A bus waiting at end-of-line for its next trip is not "unscheduled" — it's on-time, not-started.
  const fixedLiveSnapshots = useMemo(() => {
    if (scheduledSnapshots.length === 0) return liveSnapshots;

    // Build blockId → scheduled status map
    const blockToScheduled: Record<string, VehicleSnapshot> = {};
    for (const sc of scheduledSnapshots) {
      if (sc.blockId && sc.iconType === 'cursor-dashed-gray') {
        blockToScheduled[sc.blockId] = sc;
      }
    }

    return liveSnapshots.map(snap => {
      if (snap.iconType !== 'cursor-gray' || !snap.blockId) return snap;

      const scheduledMatch = blockToScheduled[snap.blockId];
      if (!scheduledMatch) return snap;

      // Vehicle is on a block with a scheduled trip — mark as on-time (not-started/between trips)
      return { ...snap, iconType: 'cursor-green' as const, delaySecs: 0 };
    });
  }, [liveSnapshots, scheduledSnapshots]);

  // Combine all snapshots
  const allSnapshots = useMemo(
    () => [...scheduledSnapshots, ...fixedLiveSnapshots],
    [scheduledSnapshots, fixedLiveSnapshots],
  );

  // Find the scheduled ghost for the currently hovered live vehicle
  const hoveredScheduledGhost = useMemo(() => {
    if (!hoveredVehicle || hoveredVehicle.source !== 'live') return null;
    return scheduledSnapshots.find(s => s.tripId === hoveredVehicle.tripId) || null;
  }, [hoveredVehicle, scheduledSnapshots]);

  // Build deck.gl layers
  const deckLayers = useMemo(() => {
    const scheduledMatched: VehicleSnapshot[] = [];  // dashed-gray: has live vehicle
    const scheduledMissing: VehicleSnapshot[] = [];  // dashed-blue: no live vehicle
    const live: VehicleSnapshot[] = [];

    // Build set of selected blockIds so we can show the matched scheduled vehicle too
    const selectedBlockIds = new Set<string>();
    if (selectedVehicleIDs.length > 0) {
      for (const s of allSnapshots) {
        if (s.source === 'live' && selectedVehicleIDs.includes(s.vid) && s.blockId) {
          selectedBlockIds.add(s.blockId);
        }
      }
    }

    for (const s of allSnapshots) {
      if (!showScheduled && s.source === 'scheduled') continue;
      if (!showRealTime && s.source === 'live') continue;

      // Vehicle filter: when active, only show selected vehicles + their scheduled match
      if (selectedVehicleIDs.length > 0) {
        if (s.source === 'live' && !selectedVehicleIDs.includes(s.vid)) continue;
        if (s.source === 'scheduled' && s.blockId && !selectedBlockIds.has(s.blockId)) continue;
        if (s.source === 'scheduled' && !s.blockId) continue;
      }

      if (s.source === 'scheduled') {
        if (s.iconType === 'cursor-dashed-blue') scheduledMissing.push(s);
        else scheduledMatched.push(s);
      } else {
        live.push(s);
      }
    }

    const onScheduledHover = (info: any) => {
      hoveredRef.current = info.object || null;
      setHoveredVehicle(info.object || null);
    };

    const layers: any[] = [
      // Missing vehicles (no GTFS-RT match) - bright blue dots
      new ScatterplotLayer({
        id: 'vehicles-missing',
        data: scheduledMissing,
        pickable: true,
        getPosition: (d: VehicleSnapshot) => [d.lon, d.lat],
        getFillColor: [50, 140, 255, 200],
        getLineColor: [30, 100, 200, 255],
        lineWidthMinPixels: 1,
        stroked: true,
        getRadius: 5,
        radiusMinPixels: 4,
        radiusMaxPixels: 8,
        radiusUnits: 'pixels',
        parameters: { depthTest: false, depthMask: false },
        onHover: onScheduledHover,
      }),
      // Scheduled matched (has live vehicle) - dashed gray arrows, rendered underneath live icons
      new IconLayer({
        id: 'vehicles-scheduled',
        data: scheduledMatched,
        pickable: true,
        getPosition: (d: VehicleSnapshot) => [d.lon, d.lat],
        getIcon: () => ({
          url: ICON_MAP['cursor-dashed-gray'],
          width: 100, height: 100,
        }),
        getSize: 36,
        getAngle: (d: VehicleSnapshot) => -d.heading,
        sizeMinPixels: 18,
        sizeMaxPixels: 52,
        parameters: { depthTest: false, depthMask: false },
        onHover: onScheduledHover,
      }),
      new IconLayer({
        id: 'vehicles-live',
        data: live,
        pickable: true,
        getPosition: (d: VehicleSnapshot) => [d.lon, d.lat],
        getIcon: (d: VehicleSnapshot) => ({
          url: ICON_MAP[d.iconType] || ICON_MAP['cursor-gray'],
          width: 100, height: 100,
        }),
        getSize: 32,
        getAngle: (d: VehicleSnapshot) => -d.heading,
        sizeMinPixels: 16,
        sizeMaxPixels: 48,
        parameters: { depthTest: false, depthMask: false },
        onHover: (info: any) => {
          hoveredRef.current = info.object || null;
          setHoveredVehicle(info.object || null);
        },
      }),
    ];

    // Blue highlight dot on scheduled ghost when hovering its live vehicle
    if (hoveredScheduledGhost) {
      layers.push(
        new ScatterplotLayer({
          id: 'scheduled-highlight',
          data: [hoveredScheduledGhost],
          pickable: false,
          getPosition: (d: VehicleSnapshot) => [d.lon, d.lat],
          getFillColor: [30, 120, 230, 220],
          getRadius: 10,
          radiusUnits: 'pixels',
          parameters: { depthTest: false, depthMask: false },
        }),
      );
    }

    return layers;
  }, [allSnapshots, showScheduled, showRealTime, hoveredScheduledGhost, selectedVehicleIDs]);

  const handleTimeChange = useCallback((time: number) => {
    setCurrentTime(time);
  }, []);

  // Project hovered vehicle to screen coords for popup
  const [hoverScreenPos, setHoverScreenPos] = useState<{ x: number; y: number } | null>(null);
  const deckRef = useRef<any>(null);

  useEffect(() => {
    if (!hoveredVehicle || !deckRef.current) {
      setHoverScreenPos(null);
      return;
    }
    const deck = deckRef.current.deck;
    if (!deck) { setHoverScreenPos(null); return; }
    const viewport = deck.getViewports()[0];
    if (!viewport) { setHoverScreenPos(null); return; }
    const [x, y] = viewport.project([hoveredVehicle.lon, hoveredVehicle.lat]);
    setHoverScreenPos({ x, y });
  }, [hoveredVehicle, viewState]);

  return (
    <>
      <div className="map-container">
        {loading && <div className="loading-overlay">Loading {agencyConfig.longName} data...</div>}
        {error && <div className="loading-overlay" style={{ background: 'rgba(180,0,0,0.8)' }}>{error}</div>}

        <DeckGL
          ref={deckRef}
          viewState={viewState}
          onViewStateChange={({ viewState: vs }) => setViewState(vs as MapViewState)}
          controller={true}
          layers={deckLayers}
          style={{ position: 'absolute', width: '100%', height: '100%' }}
          getCursor={({ isHovering }) => isHovering ? 'pointer' : 'grab'}
        >
          <Map
            mapStyle={MAP_STYLE}
            // @ts-expect-error maplibre-gl is compatible with mapbox-gl API
            mapLib={maplibregl}
          >
            {routeGeoJSON && (
              <Source type="geojson" data={routeGeoJSON}>
                <Layer
                  id="routes-layer"
                  type="line"
                  layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                  paint={{ 'line-color': '#8c8989', 'line-opacity': 0.4, 'line-width': 3 }}
                />
              </Source>
            )}
          </Map>
        </DeckGL>

        {hoveredVehicle && hoverScreenPos && (
          <div
            style={{
              position: 'absolute',
              zIndex: 10,
              left: hoverScreenPos.x + 16,
              top: hoverScreenPos.y - 10,
              background: 'white',
              borderRadius: 6,
              boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              padding: 10,
              maxWidth: 280,
              pointerEvents: 'none',
              transform: 'translateY(-50%)',
            }}
          >
            <BusDetailsPopup snapshot={hoveredVehicle} />
          </div>
        )}
      </div>

      <div className="sidebar">
        {events.length > 0 && (
          <TimeSlider
            minTime={minTime}
            maxTime={maxTime}
            currentTime={currentTime}
            timezone={agencyConfig.timezone}
            onTimeChange={handleTimeChange}
          />
        )}

        {/* Vehicle filter */}
        <VehicleFilter
          allSnapshots={allSnapshots}
          selectedVehicleIDs={selectedVehicleIDs}
          setSelectedVehicleIDs={setSelectedVehicleIDs}
        />

        <div className="toggle-group">
          <button className={`toggle-btn ${showRealTime ? 'active' : ''}`} onClick={() => setShowRealTime(!showRealTime)}>
            Show Real-Time Buses
          </button>
          <button className={`toggle-btn ${showScheduled ? 'active' : ''}`} onClick={() => setShowScheduled(!showScheduled)}>
            Show Scheduled Buses
          </button>
        </div>

        <BusLegend />
        <VehicleStatusDistribution snapshots={allSnapshots} />
        <BusBox title="Early" status="early" snapshots={allSnapshots} />
        <BusBox title="Late" status="late" snapshots={allSnapshots} />
        <BusBox title="Missing" status="missing" snapshots={allSnapshots} />
        <BusBox title="On-Time" status="onTime" snapshots={allSnapshots} />
        <BusBox title="Unscheduled" status="unscheduled" snapshots={allSnapshots} />
      </div>
    </>
  );
};

export default PlaybackMap;
