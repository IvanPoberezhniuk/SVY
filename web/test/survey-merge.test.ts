// Several sessions as one survey, its exports and the report.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { fromHex } from '@/core/crypto/bytes';
import { F_HIDDEN, F_POS_VALID, F_TIME_VALID, REC_OBS, REC_TRACK, type SvyRecord } from '@/core/crypto/record';
import type { Session } from '@/core/crypto/session';
import { exportCsv, exportGeoJson } from '@/core/survey/export';
import { buildSurvey, openPart, surveyRecords, type Survey } from '@/core/survey/merge';
import { distanceM, html, routeLegs, surveyReport } from '@/core/survey/report';
import { surveyMapData, surveyMeta, surveyNotice } from '@/features/sessions/session-model';
import { overlayData } from '@/features/map/backends/style';
import { theme } from '@/theme';

const dir = resolve(__dirname, '../../Tests/vectors');
const file = (n: string): Uint8Array => new Uint8Array(readFileSync(resolve(dir, n)));
const vec = JSON.parse(readFileSync(resolve(dir, 'v1_vector.json'), 'utf8')) as { owner_priv: string };
const priv = fromHex(vec.owner_priv);

const utf8 = new TextEncoder();
function rec(over: Partial<SvyRecord>, la = 50, lo = 30): SvyRecord {
  return {
    type: REC_OBS, flags: F_POS_VALID | F_TIME_VALID, channel: 6, rssi: -60, unixS: 1797408000, ms: 0, auth: 3, cipher: 0x44, phy: 7,
    sats: 9, second: 0, latE7: la * 1e7, lonE7: lo * 1e7, altDm: 0, hdopCenti: 80, speedDkmh: 400,
    bssid: Uint8Array.of(0xa4, 1, 2, 3, 4, 5), courseCdeg: 0, ssid: utf8.encode('Cafe'), uptimeMs: 0, seq: 0, ...over,
  };
}
const session = (records: SvyRecord[], createdUnix = 1797408000): Session =>
  ({ header: { createdUnix } as Session['header'], records, chunks: 1, state: 'closed', detail: '' });
const track = (la: number, lo: number, over: Partial<SvyRecord> = {}): SvyRecord => rec({ type: REC_TRACK, ...over }, la, lo);

const report = (s: Survey): string => surveyReport({
  title: 'T', parts: s.parts.map((p) => ({ name: `#${p.id}`, session: p.session })), skipped: s.skipped.map((k) => k.reason),
  vendorOf: () => '', colors: theme.report, generatedUnix: 1797408000,
});

describe('openPart / buildSurvey', () => {
  it('keeps readable sessions and names the rest', () => {
    const s = buildSurvey([
      openPart(9, file('v1_truncated.svy'), priv), openPart(3, file('v1_session.svy'), priv),
      openPart(5, file('v1_session.svy'), new Uint8Array(32).fill(1)), openPart(4, new Uint8Array(10), priv),
      openPart(6, file('v1_session.svy').slice(0, 112), priv),
    ]);
    expect(s.parts.map((p) => p.id)).toEqual([3, 9]);
    expect(s.skipped.map((k) => k.id)).toEqual([4, 5, 6]);
    expect(s.skipped[1]!.reason).toMatch(/wrong key/);
    expect(surveyNotice(s)?.text).toMatch(/Not included: #4: .*#5: .*#9: truncated/);
  });
});

describe('merged survey', () => {
  const a = session([track(50, 30), track(50.001, 30), rec({ rssi: -70, unixS: 1797408010 }, 50, 30)]);
  const b = session([track(51, 31), track(51.001, 31), rec({ rssi: -50, unixS: 1797500000, channel: 11 }, 50, 30.001)], 1797494400);
  const s: Survey = buildSurvey([{ id: 2, session: b }, { id: 1, session: a }]);

  it('is one AP seen in both, with the routes kept apart', () => {
    const d = surveyMapData(s);
    expect(d.aps).toHaveLength(1);
    expect(d.aps[0]).toMatchObject({ n: 2, rssi: -50, ch: 11, first: 1797408010, last: 1797500000, sessions: [1, 2] });
    expect(report(s)).toContain('<td>#1, #2</td>');
    expect(d.aps[0]!.est![1]).toBeGreaterThan(30.0005);       // pulled to the stronger sighting
    expect(overlayData(d, null).track.features).toHaveLength(2);
    expect(surveyMeta(s, 1)).toBe('#1, #2 · 2026-12-16 to 2026-12-17 · 6 records · 1 AP');
    expect(surveyNotice(s)).toBeUndefined();
  });

  it('exports say which session a row or track is from', () => {
    const parts = s.parts.map((p) => ({ name: `#${p.id}`, records: p.session.records }));
    const csv = exportCsv(surveyRecords(s), parts).trim().split('\n');
    expect(csv[0]).toMatch(/^session,type,seq/);
    expect(csv[1]).toMatch(/^#1,track/);
    expect(csv.at(-1)).toMatch(/^#2,obs/);
    const gj = JSON.parse(exportGeoJson(surveyRecords(s), parts)) as { features: { properties: { name?: string }; geometry: { type: string } }[] };
    expect(gj.features.filter((f) => f.geometry.type === 'LineString').map((f) => f.properties.name)).toEqual(['track #1', 'track #2']);
  });

  it('never counts or joins across a lost fix, a parked payload or two sessions', () => {
    const lost = track(50.5, 30, { flags: 0 });
    const recs = [track(50, 30), track(50.001, 30), lost, track(50.1, 30), track(50.101, 30)];
    expect(routeLegs(recs).map((l) => l.length)).toEqual([2, 2]);
    expect(distanceM(recs)).toBeCloseTo(221, 0);
    expect(distanceM([track(50, 30), track(50.001, 30, { speedDkmh: 5 })])).toBe(0);
    expect(report(s).match(/<polyline/g)).toHaveLength(2);
  });
});

describe('report', () => {
  it('escapes names from the air and allows no script', () => {
    const bad = `"><img src=x onerror=alert(1)><script>`;
    const out = report(buildSurvey([{ id: 1, session: session([rec({ ssid: utf8.encode(bad) })]) }, { id: 2, reason: '<b>' }]));
    expect(out).not.toMatch(/<img|<script|<b>/);
    expect(out).toContain(html(bad));
    expect(out).toContain("default-src 'none'");
  });

  it('counts security classes and copes with no GPS at all', () => {
    const mac = (n: number): Uint8Array => Uint8Array.of(0xa4, 0, 0, 0, 0, n);
    const out = report(buildSurvey([{ id: 1, session: session([
      rec({ bssid: mac(1), auth: 0, flags: 0 }), rec({ bssid: mac(2), auth: 1, flags: 0 }), rec({ bssid: mac(3), phy: 0x27, flags: F_HIDDEN, ssid: new Uint8Array() }),
    ], 0) }]));
    const stat = (k: string): string | undefined => new RegExp(`<dt>${k}</dt><dd>([^<]*)`).exec(out)?.[1];
    expect([stat('Access points'), stat('Open'), stat('WEP or WPA'), stat('WPS on'), stat('Hidden name')]).toEqual(['3', '1', '1', '1', '1']);
    expect(out).toContain('there is no map');
    expect(out).toContain('No GPS time');
    expect(out).not.toMatch(/NaN|Infinity|undefined/);
    expect(report(buildSurvey([{ id: 1, session: session([track(50, 30)]) }]))).not.toMatch(/NaN|Infinity|undefined/);
  });
});
