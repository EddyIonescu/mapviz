import { VehicleEvent } from './types';
import type { Database } from 'sql.js';

/**
 * Stub function for assigning vehicles to blocks when the GTFS-RT feed
 * does not provide block_id (or the block_ids don't match the GTFS).
 *
 * This is the case for Brockton (BAT), where all vehicles have rid='brockton'
 * and no usable block assignment. The candidate should use the GTFS database
 * to match vehicles to blocks based on spatial and temporal proximity.
 *
 * Inputs available:
 * - events: vehicle position events from the parquet, each with lat/lon,
 *   heading, server_time, vid, and (unreliable) tripId.
 * - gtfsDb: the GTFS SQLite database containing trips, stop_times, shapes,
 *   stops, and calendar_dates tables.
 *
 *
 * The result should populate blockId and rid on each event so that the
 * existing block-based matching in PlaybackMap can link live vehicles to
 * scheduled positions.
 *
 * @param events - Vehicle events to fix (mutate in place or return new array)
 * @param gtfsDb - GTFS SQLite database
 * @param agencyId - The agency identifier (e.g. 'brockton')
 * @returns Events with corrected blockId and rid fields
 */
export function fixVehicleBlockAssignment(
  events: VehicleEvent[],
  _gtfsDb: Database | null,
  _agencyId: string,
): VehicleEvent[] {
  // TODO: Implement block assignment for agencies without GTFS-RT block data.
  // For now, return events unchanged.
  return events;
}
