import type { FeatureCollection, LineString, Position } from 'geojson';
import type { RouteFeature } from './types';

/**
 * Index of route shapes keyed by route_id and route_short_name for fast lookup.
 */
export interface RouteShapeIndex {
  byId: Map<string, Position[]>;
  byShortName: Map<string, Position[]>;
}

/**
 * Build a lookup from route_id -> coordinates from the routes GeoJSON.
 */
export function buildRouteShapeIndex(
  routeGeoJSON: FeatureCollection<LineString, RouteFeature>,
): RouteShapeIndex {
  const byId = new Map<string, Position[]>();
  const byShortName = new Map<string, Position[]>();

  for (const feature of routeGeoJSON.features) {
    const coords = feature.geometry.coordinates;
    const routeId = feature.properties.route_id;
    const shortName = feature.properties.route_short_name;

    if (routeId && coords.length > 1) {
      byId.set(routeId, coords);
    }
    if (shortName && coords.length > 1 && !byShortName.has(shortName)) {
      byShortName.set(shortName, coords);
    }
  }

  return { byId, byShortName };
}

/**
 * Compute the distance between two [lon, lat] points in meters using Haversine.
 */
function haversineDistance(a: Position, b: Position): number {
  const R = 6371000;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Interpolate a point along a LineString at a given distance (in meters).
 * Returns [lon, lat] or null if the distance is beyond the shape.
 */
export function interpolateAlongShape(
  coords: Position[],
  distanceMeters: number,
): { lon: number; lat: number; heading: number } | null {
  if (coords.length < 2 || distanceMeters < 0) return null;

  let accumulated = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const segDist = haversineDistance(coords[i], coords[i + 1]);
    if (accumulated + segDist >= distanceMeters) {
      const frac = (distanceMeters - accumulated) / segDist;
      const lon = coords[i][0] + (coords[i + 1][0] - coords[i][0]) * frac;
      const lat = coords[i][1] + (coords[i + 1][1] - coords[i][1]) * frac;

      // Compute heading from this segment
      const dLon = ((coords[i + 1][0] - coords[i][0]) * Math.PI) / 180;
      const lat1 = (coords[i][1] * Math.PI) / 180;
      const lat2 = (coords[i + 1][1] * Math.PI) / 180;
      const y = Math.sin(dLon) * Math.cos(lat2);
      const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
      const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

      return { lon, lat, heading: bearing };
    }
    accumulated += segDist;
  }

  // Past end of shape — return last point
  const last = coords[coords.length - 1];
  const prev = coords[coords.length - 2];
  const dLon = ((last[0] - prev[0]) * Math.PI) / 180;
  const lat1 = (prev[1] * Math.PI) / 180;
  const lat2 = (last[1] * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return { lon: last[0], lat: last[1], heading: bearing };
}

/**
 * Look up route shape coordinates for a given route identifier.
 * Tries by route_id first, then by route_short_name.
 */
export function getShapeForRoute(
  index: RouteShapeIndex,
  rid: string,
): Position[] | undefined {
  return index.byId.get(rid) || index.byShortName.get(rid);
}
