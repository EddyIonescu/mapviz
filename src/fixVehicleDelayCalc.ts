import { VehicleEvent, VehicleSnapshot } from './types';

/**
 * Estimate the delay of a live vehicle in seconds.
 *
 * Positive = behind schedule (late), negative = ahead of schedule (early).
 * Returns null if delay cannot be determined.
 *
 * Current implementation: rough distance-based estimation.
 * Assumes ~30km/h average bus speed to convert the gap between
 * scheduledDistanceAlongRoute and actualDistanceAlongRoute into seconds.
 *
 * This function is intended to be improved by an interview candidate.
 *
 * Suggested improvements:
 * 1. Use the GTFS scheduled positions to compute time-based delay.
 *    The app already computes scheduled positions via getScheduledPositions()
 *    in scheduledPositions.ts, which returns VehicleSnapshot[] containing:
 *      - tripId, blockId: identifies the scheduled trip
 *      - lat, lon: the interpolated scheduled position on the route shape
 *      - scheduledDistanceAlongRoute: how far along the shape the bus should be
 *      - label: trip headsign
 *
 *    These scheduled snapshots are matched to live vehicles by blockId in
 *    PlaybackMap.tsx (see scheduledSnapshots and fixedLiveSnapshots).
 *
 *    Example usage in PlaybackMap context:
 *
 *      // scheduledSnapshots is already computed — find the match for a live vehicle:
 *      const scheduledMatch = scheduledSnapshots.find(
 *        sc => sc.blockId === liveVehicle.blockId
 *      );
 *
 *      if (scheduledMatch) {
 *        // scheduledMatch.tripId — the GTFS trip this block should be on
 *        // scheduledMatch.lat/lon — where the bus should be right now
 *        // scheduledMatch.scheduledDistanceAlongRoute — distance along shape
 *        //
 *        // Compare with the live vehicle's actual position to compute delay.
 *        // For a time-based approach, the candidate could also look at the
 *        // stop_times for scheduledMatch.tripId to get the scheduled
 *        // arrival_time at the vehicle's current stop.
 *      }
 *
 * 2. Handle edge cases:
 *    - Vehicles near the start of a trip (stopIndex 0-1) may not have a
 *      meaningful delay yet.
 *    - Vehicles past the last stop (trip ended) should not be marked early.
 *    - Vehicles with hasStartedTrip=0 are deadheading/between trips and
 *      should return 0 (on time) or null.
 *
 * 3. Could use interpolation between the before/after stops for more accurate delay
 *
 * @param event - A vehicle event from the parquet file, or a vehicle snapshot
 * @returns Delay in seconds, or null if unknown
 */
export function fixVehicleDelayCalc(event: VehicleEvent | VehicleSnapshot): number | null {
  // Vehicles that haven't started their trip have no meaningful delay
  if (event.hasStartedTrip === 0) {
    return 0;
  }

  if (event.scheduledDistanceAlongRoute <= 0 || event.actualDistanceAlongRoute <= 0) {
    return null;
  }

  // Current approach: convert distance gap to time at ~30km/h (8.33 m/s)
  // scheduled > actual → vehicle is behind where it should be → late (positive)
  // actual > scheduled → vehicle is ahead → early (negative)
  const METERS_PER_SECOND = 8.33;
  const distDiff = event.scheduledDistanceAlongRoute - event.actualDistanceAlongRoute;
  return distDiff / METERS_PER_SECOND;
}
