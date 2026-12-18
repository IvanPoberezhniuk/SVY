import { type ExportFormat } from '@/core/survey/export';

/** Download menu: format, what it holds. */
/** How often the map and table follow the playhead, ms (the bar follows every frame). */
export const PLAYBACK_UPDATE_MS = 66;

export const EXPORTS: [ExportFormat, string, string][] = [
  ['csv', 'CSV', 'every record, one row each'],
  ['geojson', 'GeoJSON', 'APs as points + track, for GIS'],
  ['kml', 'KML', 'APs + track, for Google Earth'],
  ['wigle', 'WiGLE CSV', 'for upload to wigle.net'],
];
