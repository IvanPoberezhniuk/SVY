// Survey report: one self-contained HTML page (no scripts, no network) with a
// summary, a map sketch, channel use and the AP list. Opens offline and
// prints to PDF. Plaintext, like the other exports.
//
// SSIDs are chosen by strangers: every value goes through html(), and the
// page's CSP blocks scripts and any request even if one slipped through.

import { aggregate, apPos, seenIn, type ApRow, type LatLon } from './aggregate';
import { SVY_STATE_TEXT } from './state-text';
import { authClass, authName, durationStr, latLonStr, PHY_WPS, utcStr } from '../format';
import { lat, lon, posValid, REC_OBS, REC_TRACK, timeValid, type SvyRecord } from '../crypto/record';
import type { Session } from '../crypto/session';

export interface ReportColors { ink: string; dim: string; line: string; surface: string; ap: string; alert: string }

export interface ReportInput {
  title: string;
  parts: readonly { name: string; session: Session }[];
  /** Sessions left out of a merged survey, one line each. */
  skipped: readonly string[];
  /** Vendor of a BSSID, '' if unknown. */
  vendorOf: (bssid: string) => string;
  colors: ReportColors;
  generatedUnix: number;
}

const M_PER_DEG_LAT = 110574;
/** Below this speed (km/h x 10) GPS jitter of a parked payload would add up to distance. */
const MOVING_DKMH = 36;
const CHANNELS = Array.from({ length: 13 }, (_, i) => i + 1);

export function html(v: string | number): string {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const mPerDegLon = (latDeg: number): number => 111320 * Math.cos((latDeg * Math.PI) / 180);

/** Metres between two close points (flat-earth: fine over one GPS second). */
function metres(a: LatLon, b: LatLon): number {
  return Math.hypot((b[0] - a[0]) * M_PER_DEG_LAT, (b[1] - a[1]) * mPerDegLon(a[0]));
}

const lengthStr = (m: number): string => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);

/** Route pieces with a fix throughout: a lost fix splits the line, so nothing
 *  is drawn or counted across it. */
export function routeLegs(records: readonly SvyRecord[]): SvyRecord[][] {
  const legs: SvyRecord[][] = [];
  let leg: SvyRecord[] = [];
  for (const r of records) {
    if (r.type !== REC_TRACK) continue;
    if (posValid(r)) leg.push(r);
    else if (leg.length > 0) {
      legs.push(leg);
      leg = [];
    }
  }
  if (leg.length > 0) legs.push(leg);
  return legs;
}

/** Distance travelled, m: steps made while moving at 3.6 km/h or more. */
export function distanceM(records: readonly SvyRecord[]): number {
  let m = 0;
  for (const leg of routeLegs(records)) {
    for (let i = 1; i < leg.length; i++) {
      const [a, b] = [leg[i - 1]!, leg[i]!];
      if (b.speedDkmh >= MOVING_DKMH) m += metres([lat(a), lon(a)], [lat(b), lon(b)]);
    }
  }
  return m;
}

/** First to last record, ms (uptime_ms wraps after 49.7 days). */
function durationMs(records: readonly SvyRecord[]): number {
  const n = records.length;
  return n > 1 ? (records[n - 1]!.uptimeMs - records[0]!.uptimeMs) >>> 0 : 0;
}

const isAlert = (ap: ApRow): boolean => authClass(ap.auth) !== 'ok';

/** Open and weak first, then the strongest. */
export function reportOrder(aps: readonly ApRow[]): ApRow[] {
  const rank = { open: 0, weak: 1, ok: 2 };
  return [...aps].sort((a, b) => rank[authClass(a.auth)] - rank[authClass(b.auth)] || b.rssi - a.rssi);
}

const MAP_W = 720;
const MAP_H = 420;
const MAP_PAD = 24;

/** Routes and APs to scale on a plain background (no tiles: works offline). */
function mapSvg(parts: ReportInput['parts'], aps: readonly ApRow[], c: ReportColors): string {
  const legs = parts.flatMap((p) => routeLegs(p.session.records).map((l) => l.map((r): LatLon => [lat(r), lon(r)])));
  const dots = aps.flatMap((ap) => {
    const pos = apPos(ap);
    return pos ? [{ ap, pos }] : [];
  });
  let [s, w, n, e] = [90, 180, -90, -180];
  for (const [la, lo] of [...legs.flat(), ...dots.map((d) => d.pos)]) {
    s = Math.min(s, la); n = Math.max(n, la);
    w = Math.min(w, lo); e = Math.max(e, lo);
  }
  if (n < s) return '<p>No record had a GPS position, so there is no map.</p>';
  const kx = mPerDegLon((s + n) / 2);
  // At least 50 m across: a payload on a desk is a spot, not a scribble.
  const scale = Math.max(((e - w) * kx) / (MAP_W - 2 * MAP_PAD), ((n - s) * M_PER_DEG_LAT) / (MAP_H - 2 * MAP_PAD), 50 / MAP_W);
  const x = (lo: number): string => (MAP_W / 2 + ((lo - (w + e) / 2) * kx) / scale).toFixed(1);
  const y = (la: number): string => (MAP_H / 2 - ((la - (s + n) / 2) * M_PER_DEG_LAT) / scale).toFixed(1);
  const lines = legs.filter((l) => l.length > 1)
    .map((l) => `<polyline points="${l.map(([la, lo]) => `${x(lo)},${y(la)}`).join(' ')}" fill="none" stroke="${c.dim}" stroke-width="2"/>`);
  // Alerts last, on top. Shape as well as colour, so it survives a grey print.
  const marks = [...dots].reverse().map(({ ap, pos: [la, lo] }) => {
    const tip = `<title>${html(`${ap.ssid || '<hidden>'} · ${authName(ap.auth)} · ch ${ap.ch} · ${ap.rssi} dBm`)}</title>`;
    const ring = `stroke="${c.surface}" stroke-width="1.5"`;
    return isAlert(ap)
      ? `<path d="M${x(lo)} ${y(la)}m0 -7l6.5 11h-13z" fill="${c.alert}" ${ring}>${tip}</path>`
      : `<circle cx="${x(lo)}" cy="${y(la)}" r="4.5" fill="${c.ap}" ${ring}>${tip}</circle>`;
  });
  const bar = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((m) => m / scale >= 60) ?? 100000;
  return `<svg viewBox="0 0 ${MAP_W} ${MAP_H}" role="img" aria-label="Map of the route and access points, north up">
${lines.join('')}${marks.join('')}
<path d="M12 ${MAP_H - 12}h${(bar / scale).toFixed(1)}" stroke="${c.ink}" stroke-width="2"/>
<text x="12" y="${MAP_H - 18}">${html(lengthStr(bar))}</text></svg>
<p class="key"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 1l6 11h-12z" fill="${c.alert}"/></svg> open, WEP or WPA
<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="4.5" fill="${c.ap}"/></svg> other
<svg width="22" height="14" viewBox="0 0 22 14"><path d="M1 7h20" stroke="${c.dim}" stroke-width="2"/></svg> route. North is up.</p>`;
}

const table = (head: string[], rows: string[][]): string =>
  `<table><thead><tr>${head.map((h) => `<th>${html(h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export function surveyReport(input: ReportInput): string {
  const { parts, colors: c } = input;
  const records = parts.flatMap((p) => p.session.records);
  const aps = reportOrder(aggregate(records));
  const obs = records.filter((r) => r.type === REC_OBS);
  const located = obs.filter(posValid).length;
  const count = (f: (ap: ApRow) => boolean): number => aps.filter(f).length;
  const times = records.filter(timeValid).map((r) => r.unixS);
  const from = times.reduce((a, b) => Math.min(a, b), Infinity);
  const to = times.reduce((a, b) => Math.max(a, b), 0);

  const stats: [string, string | number][] = [
    ['Access points', aps.length],
    ['Open', count((a) => authClass(a.auth) === 'open')],
    ['WEP or WPA', count((a) => authClass(a.auth) === 'weak')],
    ['WPS on', count((a) => (a.phy & PHY_WPS) !== 0)],
    ['Hidden name', count((a) => a.hidden || !a.ssid)],
    ['Recorded', durationStr(parts.reduce((ms, p) => ms + durationMs(p.session.records), 0))],
    ['Travelled', lengthStr(parts.reduce((m, p) => m + distanceM(p.session.records), 0))],
  ];

  const bySec = new Map<string, number>();
  for (const ap of aps) bySec.set(authName(ap.auth), (bySec.get(authName(ap.auth)) ?? 0) + 1);
  const perCh = CHANNELS.map((ch) => ({ ch, n: count((a) => a.ch === ch) }));
  const maxCh = Math.max(1, ...perCh.map((x) => x.n));
  const vendors = aps.map((ap) => input.vendorOf(ap.bssid));
  const withVendor = vendors.some((v) => v !== '');
  const merged = parts.length > 1;
  const sessionsOf = seenIn(parts.map((p) => ({ name: p.name, records: p.session.records })));

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(input.title)}</title>
<style>
:root { color-scheme: light; }
body { margin: 24px auto; padding: 0 16px; max-width: 960px; background: ${c.surface}; color: ${c.ink}; font: 14px/1.45 system-ui, sans-serif; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
h1 { font-size: 22px; margin: 0; } h2 { font-size: 16px; margin: 28px 0 8px; break-after: avoid; }
p { margin: 4px 0; } .dim, .key { color: ${c.dim}; } .key svg { vertical-align: -2px; margin-left: 8px; }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 12px; margin: 20px 0 0; }
dl div { border-top: 1px solid ${c.line}; padding-top: 6px; } dt { color: ${c.dim}; } dd { margin: 0; font-size: 22px; }
.map { width: 100%; border: 1px solid ${c.line}; break-inside: avoid; } .map > svg { display: block; width: 100%; height: auto; } .map text { font-size: 12px; fill: ${c.ink}; } .map > p { padding: 6px 12px; }
.wide { overflow-x: auto; } table { border-collapse: collapse; width: 100%; } thead { display: table-header-group; } tr { break-inside: avoid; }
th, td { text-align: left; padding: 4px 10px 4px 0; border-bottom: 1px solid ${c.line}; vertical-align: top; } th { color: ${c.dim}; font-weight: 600; }
.aps td { font-size: 12px; } .aps td:first-child { overflow-wrap: anywhere; } .mono { font-family: ui-monospace, Consolas, monospace; white-space: nowrap; }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 0 32px; }
.ch { width: 100%; } .ch td { border: 0; padding: 1px 8px 1px 0; vertical-align: middle; } .ch td:nth-child(-n+2) { width: 1%; text-align: right; }
.bar { height: 12px; background: ${c.ap}; border-radius: 0 4px 4px 0; }
@media print { body { margin: 0; max-width: none; } }
</style></head><body>
<h1>${html(input.title)}</h1>
<p class="dim">${times.length > 0 ? `${html(utcStr(from))} to ${html(utcStr(to))}` : 'No GPS time in the recording'}. Report made ${html(utcStr(input.generatedUnix))}.</p>
<dl>${stats.map(([k, v]) => `<div><dt>${html(k)}</dt><dd>${html(v)}</dd></div>`).join('')}</dl>
<h2>Map</h2>
<div class="map">${mapSvg(parts, aps, c)}</div>
<p class="dim">Positions are estimates from signal strength. They lie near the route, so an access point off to one side can be farther away than shown. ${
  obs.length > 0 ? `${Math.round((located / obs.length) * 100)}% of ${obs.length} sightings had a GPS fix.` : 'There were no sightings.'}</p>
<div class="cols"><section><h2>Security</h2>
${table(['Type', 'Access points'], [...bySec].sort((a, b) => b[1] - a[1]).map(([k, n]) => [html(k), String(n)]))}
</section><section><h2>Access points per channel (2.4 GHz)</h2>
<table class="ch"><tbody>${perCh.map(({ ch, n }) =>
  `<tr><td>${ch}</td><td>${n}</td><td>${n > 0 ? `<div class="bar" style="width:${((n / maxCh) * 100).toFixed(1)}%"></div>` : ''}</td></tr>`).join('')}</tbody></table>
</section></div>
<h2>Recordings</h2>
${table(['Session', 'Started', 'Length', 'Travelled', 'Records', 'File check'], parts.map(({ name, session: s }) => [
  html(name), html(s.header.createdUnix ? utcStr(s.header.createdUnix) : 'before GPS time'), html(durationStr(durationMs(s.records))),
  html(lengthStr(distanceM(s.records))), String(s.records.length), html(SVY_STATE_TEXT[s.state] + (s.detail ? ` (${s.detail})` : '')),
]))}
${input.skipped.length > 0 ? `<p><strong>Not included:</strong> ${html(input.skipped.join('; '))}</p>` : ''}
<h2>Access points</h2>
<p class="dim">Open and weakly protected first, then by signal.</p>
<div class="wide aps">${table(
  ['Name', ...(merged ? ['Sessions'] : []), 'BSSID', ...(withVendor ? ['Vendor'] : []), 'Ch', 'Security', 'Best dBm', 'Seen', 'Position'],
  aps.map((ap, i) => {
    const pos = apPos(ap);
    return [
      ap.hidden || !ap.ssid ? '<span class="dim">hidden</span>' : `<bdi>${html(ap.ssid)}</bdi>`,
      ...(merged ? [html((sessionsOf.get(ap.bssid) ?? []).join(', '))] : []),
      `<span class="mono">${html(ap.bssid)}</span>`, ...(withVendor ? [html(vendors[i]!)] : []), String(ap.ch),
      html(authName(ap.auth) + ((ap.phy & PHY_WPS) !== 0 ? ' + WPS' : '')), String(ap.rssi), String(ap.n),
      pos ? `<span class="mono">${latLonStr(pos[0], pos[1])}</span>` : '<span class="dim">no fix</span>',
    ];
  }),
)}</div>
</body></html>
`;
}
