# MapViz - Playback Map

A React app for playing back transit vehicle positions from parquet files, showing live vs scheduled positions on a map with OTP status classification.

## Setup

```bash
npm install
npm start
```

Opens at http://localhost:3001.

## Data Files

Place these in the `public/` directory:

- **Parquet files** - Vehicle position data exported from orion (e.g. `brampton_vehicle_positions.parquet`, `brockton_vehicle_positions.parquet`)
- **GTFS SQLite DBs** - Downloaded from Transify API (Brotli-compressed, decompress before use). Named e.g. `brampton_gtfs.db`, `brockton_gtfs.db`

## Agencies

Configured in `src/agencies.json`. Each agency specifies:
- Default map position and zoom
- Timezone (used for GTFS schedule queries)
- Parquet and GTFS DB filenames

Currently supported: **Brampton Transit**, **RTD** (Denver), **Brockton Area Transit (BAT)**.

## Architecture

- **Parquet loading** - `hyparquet` reads vehicle positions in the browser
- **GTFS schedule** - `sql.js` loads the SQLite DB in the browser, queries stop_times/trips/shapes to compute scheduled positions (same SQL approach as orion)
- **Matching** - Live vehicles are matched to scheduled trips by `blockId` (like orion's `joinVehicleLocations`)
- **Map** - `maplibre-gl` (no token needed) with `deck.gl` IconLayer for vehicles, ScatterplotLayer for missing buses
- **Delay estimation** - Distance-based (`fixVehicleDelayCalc.ts`)

## Parquet Schema

| Column | Type | Description |
|--------|------|-------------|
| rid | string | Route ID (or agency name if unassigned) |
| vid | string | Vehicle ID |
| lat, lon | string | GPS coordinates |
| heading | double | Vehicle heading in degrees |
| tripId | string | Assigned GTFS trip ID |
| blockId | string | GTFS block ID |
| stopIndex | int | Current stop sequence |
| server_time | int64 | Epoch milliseconds when orion recorded the position |
| secsSinceReport | int | Seconds since the vehicle last reported |
| scheduledDistanceAlongRoute | double | Where the bus should be (meters along shape), -1 if unknown |
| actualDistanceAlongRoute | double | Where the bus actually is (meters along shape), -1 if unknown |
| hasStartedTrip | int | 0 = deadheading/between trips, 1 = on a trip |
