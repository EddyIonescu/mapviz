import { VehicleEvent } from './types';
import type { Database } from 'sql.js';

/**
 * Stub function for correcting trip assignment within a block.
 *
 * This function is intended to be improved by an interview candidate.
 *
 * Context: Vehicles are already matched to blocks (via blockId from the
 * GTFS-RT feed). However, the trip_id reported by GTFS-RT can be wrong
 * when a vehicle is significantly delayed. For example:
 *
 * - Vehicle 631 on Brampton at 5pm April 9: the GTFS-RT says it's on
 *   trip A, but the estimated delay is >15 minutes late (or >10 minutes
 *   early). This likely means the vehicle has moved on to the next (or
 *   previous) trip on its block, and the GTFS-RT feed hasn't updated
 *   the trip_id yet.
 *
 * The candidate should:
 * 1. Identify vehicles with suspiciously large delays (e.g. >10 min early
 *    or >15 min late).
 * 2. Look up all trips on the same block from the GTFS database.
 * 3. For each candidate trip on the block, check:
 *    a. Is the trip active at the current time? (stop_times bracket the
 *       current time-of-day)
 *    b. Does the vehicle's position along the route shape make sense for
 *       this trip? (project the vehicle onto the trip's shape and compare
 *       actualDistanceAlongRoute with the expected scheduledDistanceAlongRoute)
 * 4. Reassign event.tripId to the best-matching trip on the block.
 *
 * Inputs available:
 * - events: vehicle position events with tripId, blockId, vid,
 *   scheduledDistanceAlongRoute, actualDistanceAlongRoute, server_time.
 * - gtfsDb: the GTFS SQLite database with trips (trip_id, block_id,
 *   route_id, shape_id), stop_times, and shapes tables.
 *
 * @param events - Array of vehicle position events from the parquet file
 * @param gtfsDb - GTFS SQLite database for looking up block/trip relationships
 * @param agencyId - The agency identifier
 * @returns The events array with corrected tripId fields
 */
export function fixVehicleTripAssignment(
  events: VehicleEvent[],
  _gtfsDb: Database | null,
  _agencyId: string,
): VehicleEvent[] {
  // TODO: Implement trip reassignment within blocks for vehicles with
  // suspiciously large delays.
  //
  //
  // For now, return events unchanged.
  return events;
}
