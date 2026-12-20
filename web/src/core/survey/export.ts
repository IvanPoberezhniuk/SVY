// Session exports: CSV, GeoJSON, KML, WiGLE CSV. Same columns and rules as
// tools/svy.py so files from the phone and the PC tool match.

import { aggregate, apPos } from './aggregate';
import { AUTH, authName, CIPHER_NAMES, cipherStr, phyStr, PHY_WPS, utcStr } from '../format';
import {
  bssidStr, F_HIDDEN, F_POS_INTERP, HDOP_UNKNOWN, isoTime, lat, lon, posValid, REC_MARK, REC_OBS,
  REC_TRACK, ssidStr, timeValid, type SvyRecord,
} from '../crypto/record';
import { HDOP_UERE_M } from '../status-events';

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const csvRow = (cells: (string | number)[]): string => cells.map(csvCell).join(',') + '\n';

const TYPE_NAMES: Record<number, string> = { [REC_OBS]: 'obs', [REC_TRACK]: 'track', [REC_MARK]: 'mark' };

/** One session of a merged survey. With parts, each record or track says which
 *  session it is from; without, the output is that of tools/svy.py. */
export interface ExportPart { name: string; records: SvyRecord[] }

export function exportCsv(records: SvyRecord[], parts?: ExportPart[]): string {
  let out = csvRow([
    ...(parts ? ['session'] : []),
    'type', 'seq', 'utc', 'unix_s', 'ms', 'uptime_ms', 'lat', 'lon', 'alt_m', 'pos_valid', 'interp',
    'sats', 'hdop', 'speed_kmh', 'course_deg', 'bssid', 'ssid', 'hidden', 'channel', 'rssi', 'auth',
    'cipher', 'phy',
  ]);
  const rows = parts ? parts.flatMap((p) => p.records.map((r) => ({ r, from: [p.name] }))) : records.map((r) => ({ r, from: [] }));
  for (const { r, from } of rows) {
    const obs = r.type === REC_OBS;
    out += csvRow([
      ...from,
      TYPE_NAMES[r.type] ?? '?', r.seq, isoTime(r), r.unixS, r.ms, r.uptimeMs,
      lat(r).toFixed(7), lon(r).toFixed(7), r.altDm / 10, posValid(r) ? 1 : 0,
      (r.flags & F_POS_INTERP) !== 0 ? 1 : 0, r.sats,
      r.hdopCenti === HDOP_UNKNOWN ? '' : r.hdopCenti / 100, r.speedDkmh / 10, r.courseCdeg / 100,
      obs ? bssidStr(r.bssid) : '', obs ? ssidStr(r.ssid) : '', (r.flags & F_HIDDEN) !== 0 ? 1 : 0,
      r.channel || '', obs ? r.rssi : '', obs ? authName(r.auth) : '', obs ? cipherStr(r.cipher) : '',
      phyStr(r.phy),
    ]);
  }
  return out;
}

const trackCoords = (records: SvyRecord[]): [number, number][] =>
  records.filter((r) => r.type === REC_TRACK && posValid(r)).map((r) => [lon(r), lat(r)]);

/** Tracks to draw: one line per session, never joined across sessions. */
const tracks = (records: SvyRecord[], parts?: ExportPart[]): { name: string; coords: [number, number][] }[] =>
  (parts ? parts.map((p) => ({ name: `track ${p.name}`, coords: trackCoords(p.records) })) : [{ name: 'track', coords: trackCoords(records) }])
    .filter((t) => t.coords.length >= 2);

export function exportGeoJson(records: SvyRecord[], parts?: ExportPart[]): string {
  const features: object[] = [];
  for (const ap of aggregate(records)) {
    const pos = apPos(ap);
    if (pos === null) continue;
    const { est: _e, best: _b, ...props } = ap;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [pos[1], pos[0]] },
      properties: { ...props, auth: authName(ap.auth) },
    });
  }
  for (const { name, coords } of tracks(records, parts)) {
    features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: { name } });
  }
  for (const { name, records: recs } of parts ?? [{ name: '', records }]) {
    for (const r of recs) {
      if (r.type === REC_MARK && posValid(r)) {
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lon(r), lat(r)] },
          properties: { name: name ? `mark ${name}/${r.seq}` : `mark ${r.seq}`, utc: isoTime(r) },
        });
      }
    }
  }
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 1);
}

const xml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function exportKml(records: SvyRecord[], parts?: ExportPart[]): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>SVY session</name>',
  ];
  for (const ap of aggregate(records)) {
    const pos = apPos(ap);
    if (pos === null) continue;
    const name = ap.ssid || `<hidden ${ap.bssid}>`;
    const desc = `${ap.bssid} ch${ap.ch} ${authName(ap.auth)} max ${ap.rssi} dBm, ${ap.n} sightings`;
    out.push(
      `<Placemark><name>${xml(name)}</name><description>${xml(desc)}</description>` +
        `<Point><coordinates>${pos[1].toFixed(7)},${pos[0].toFixed(7)},0</coordinates></Point></Placemark>`,
    );
  }
  for (const t of tracks(records, parts)) {
    const coords = t.coords.map(([lo, la]) => `${lo.toFixed(7)},${la.toFixed(7)},0`).join(' ');
    out.push(`<Placemark><name>${xml(t.name)}</name><LineString><coordinates>${coords}</coordinates></LineString></Placemark>`);
  }
  out.push('</Document></kml>');
  return out.join('\n');
}

function wigleAuth(r: SvyRecord): string {
  const pair = CIPHER_NAMES[r.cipher & 0xf] ?? '';
  const base = r.auth === AUTH.OPEN ? '' : r.auth === AUTH.WEP ? '[WEP]' : `[${authName(r.auth) === '?' ? 'UNKNOWN' : authName(r.auth)}-${pair}]`;
  return base + ((r.phy & PHY_WPS) !== 0 ? '[WPS]' : '') + '[ESS]';
}

export function exportWigle(records: SvyRecord[]): string {
  let out =
    'WigleWifi-1.4,appRelease=svy-0.1,model=ESP32-S3,release=1,device=svy,display=,board=,brand=svy\n';
  out += csvRow([
    'MAC', 'SSID', 'AuthMode', 'FirstSeen', 'Channel', 'RSSI', 'CurrentLatitude', 'CurrentLongitude',
    'AltitudeMeters', 'AccuracyMeters', 'Type',
  ]);
  for (const r of records) {
    if (r.type !== REC_OBS || !posValid(r) || !timeValid(r)) continue;
    const seen = utcStr(r.unixS).slice(0, 19);
    const acc = r.hdopCenti !== HDOP_UNKNOWN ? HDOP_UERE_M * (r.hdopCenti / 100) : 10;
    out += csvRow([
      bssidStr(r.bssid), ssidStr(r.ssid), wigleAuth(r), seen, r.channel, r.rssi,
      lat(r).toFixed(7), lon(r).toFixed(7), r.altDm / 10, acc.toFixed(1), 'WIFI',
    ]);
  }
  return out;
}

export type ExportFormat = 'csv' | 'geojson' | 'kml' | 'wigle';

export const EXPORTERS: Record<ExportFormat, { fn: (r: SvyRecord[], parts?: ExportPart[]) => string; ext: string; mime: string }> = {
  csv: { fn: exportCsv, ext: 'csv', mime: 'text/csv' },
  geojson: { fn: exportGeoJson, ext: 'geojson', mime: 'application/geo+json' },
  kml: { fn: exportKml, ext: 'kml', mime: 'application/vnd.google-earth.kml+xml' },
  wigle: { fn: exportWigle, ext: 'wigle.csv', mime: 'text/csv' },
};
