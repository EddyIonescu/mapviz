export interface AgencyConfig {
  id: string;
  shortName: string;
  longName: string;
  defaultLat: number;
  defaultLon: number;
  defaultZoom: number;
  earlyTolerance: number;
  lateTolerance: number;
  feedID: string;
  timezone: string;
  parquetFile: string;
  gtfsDbFile: string;
}

export interface VehicleEvent {
  rid: string;
  vid: string;
  lat: number;
  lon: number;
  heading: number;
  tripId: string;
  stopIndex: number;
  status: string;
  secsSinceReport: number;
  stopId: string;
  label: string;
  agency_id: string;
  server_date: string;
  server_time: number;
  scheduledDistanceAlongRoute: number;
  actualDistanceAlongRoute: number;
  blockId: string | null;
  hasStartedTrip: number;
}

export interface VehicleSnapshot {
  rid: string;
  vid: string;
  lat: number;
  lon: number;
  heading: number;
  tripId: string;
  stopIndex: number;
  secsSinceReport: number;
  server_time: number;
  scheduledDistanceAlongRoute: number;
  actualDistanceAlongRoute: number;
  hasStartedTrip: number;
  blockId: string | null;
  label: string;
  status: string;
  iconType: IconType;
  source: 'live' | 'scheduled';
  delaySecs: number | null;
}

export type IconType = 'cursor-green' | 'cursor-yellow' | 'cursor-red' | 'cursor-gray' | 'cursor-dashed-blue' | 'cursor-dashed-gray';

export type VehicleStatus = 'early' | 'late' | 'onTime' | 'missing' | 'unscheduled';

export interface RouteFeature {
  route_id: string;
  route_short_name: string;
  route_long_name: string;
  route_color?: string;
}
