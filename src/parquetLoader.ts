import { parquetRead, parquetMetadataAsync } from 'hyparquet';
import { VehicleEvent } from './types';

export async function loadParquetData(url: string): Promise<VehicleEvent[]> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch parquet file: ${response.status} ${response.statusText}`);
  }
  const arrayBuffer = await response.arrayBuffer();

  const metadata = await parquetMetadataAsync(arrayBuffer);
  const numRows = Number(metadata.num_rows);

  const events: VehicleEvent[] = [];

  await parquetRead({
    file: arrayBuffer,
    metadata,
    onComplete: (rows: unknown[][]) => {
      const columns = metadata.schema.slice(1).map(col => col.name);

      for (const row of rows) {
        const obj: Record<string, unknown> = {};
        columns.forEach((col, i) => {
          obj[col] = row[i];
        });

        events.push({
          rid: String(obj.rid ?? ''),
          vid: String(obj.vid ?? ''),
          lat: parseFloat(String(obj.lat ?? '0')),
          lon: parseFloat(String(obj.lon ?? '0')),
          heading: Number(obj.heading ?? 0),
          tripId: String(obj.tripId ?? ''),
          stopIndex: Number(obj.stopIndex ?? 0),
          status: String(obj.status ?? ''),
          secsSinceReport: Number(obj.secsSinceReport ?? 0),
          stopId: String(obj.stopId ?? ''),
          label: String(obj.label ?? ''),
          agency_id: String(obj.agency_id ?? ''),
          server_date: String(obj.server_date ?? ''),
          server_time: Number(obj.server_time ?? 0),
          scheduledDistanceAlongRoute: Number(obj.scheduledDistanceAlongRoute ?? -1),
          actualDistanceAlongRoute: Number(obj.actualDistanceAlongRoute ?? -1),
          blockId: obj.blockId ? String(obj.blockId) : null,
          hasStartedTrip: Number(obj.hasStartedTrip ?? 0),
        });
      }
    },
  });

  return events;
}
