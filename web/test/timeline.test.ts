// Session playback timeline (src/core/survey/timeline.ts) and clock.

import { describe, expect, it, vi } from 'vitest';

import { F_POS_VALID, F_TIME_VALID, REC_MARK, REC_OBS, REC_TRACK, type SvyRecord } from '@/core/crypto/record';
import { aggregate } from '@/core/survey/aggregate';
import { elapsedStr } from '@/core/format';
import {
  buildTimeline, clockAt, countAt, inGap, posAt, PrefixAggregator, seenAt, splitTrack, stepRecord,
} from '@/core/survey/timeline';
import { PlaybackClock } from '@/features/playback/clock';

let seq = 0;
function rec(type: number, uptimeMs: number, o: { pos?: [number, number]; bssid?: number; rssi?: number; unixS?: number } = {}): SvyRecord {
  return {
    type, flags: (o.pos ? F_POS_VALID : 0) | (o.unixS ? F_TIME_VALID : 0), channel: 6, rssi: o.rssi ?? -60,
    unixS: o.unixS ?? 0, ms: 0, auth: 3, cipher: 4, phy: 0, sats: 7, second: 0,
    latE7: Math.round((o.pos?.[0] ?? 0) * 1e7), lonE7: Math.round((o.pos?.[1] ?? 0) * 1e7), altDm: 0,
    hdopCenti: 100, speedDkmh: 0, bssid: new Uint8Array([0, 1, 2, 3, 4, o.bssid ?? 0]), courseCdeg: 0,
    ssid: new TextEncoder().encode(`ap${o.bssid ?? 0}`), uptimeMs, seq: seq++,
  };
}

// 10 s flight: no fix for the first 2 s, then a straight line north.
function flight(): SvyRecord[] {
  seq = 0;
  return [
    rec(REC_OBS, 1000, { bssid: 1 }),
    rec(REC_TRACK, 3000, { pos: [48, 25], unixS: 1797596818 }),
    rec(REC_OBS, 4000, { pos: [48.001, 25], bssid: 1, rssi: -40 }),
    rec(REC_MARK, 5000, { pos: [48.002, 25] }),
    rec(REC_TRACK, 7000, { pos: [48.004, 25] }),
    rec(REC_OBS, 9000, { pos: [48.006, 25], bssid: 2 }),
    rec(REC_TRACK, 11000, { pos: [48.008, 25] }),
  ];
}

describe('buildTimeline', () => {
  const tl = buildTimeline(flight());
  it('runs on uptime from the first record', () => {
    expect(tl.duration).toBe(10000);
    expect(Array.from(tl.t)).toEqual([0, 2000, 3000, 4000, 6000, 8000, 10000]);
    expect(tl.marks).toEqual([4000]);
  });
  it('finds the records at a time, a record exactly at it included', () => {
    expect(countAt(tl, -1)).toBe(0);
    expect(countAt(tl, 0)).toBe(1);
    expect(countAt(tl, 2999)).toBe(2);
    expect(countAt(tl, 3000)).toBe(3);
    expect(countAt(tl, 1e9)).toBe(7);
  });
  it('counts distinct APs seen', () => {
    expect(seenAt(tl, 0)).toBe(1);
    expect(seenAt(tl, 7999)).toBe(1);
    expect(seenAt(tl, 8000)).toBe(2);
  });
  it('interpolates the position and marks the stretch without a fix', () => {
    expect(posAt(tl, 1000)).toBeNull();
    expect(posAt(tl, 5000)![0]).toBeCloseTo(48.003, 6);
    expect(posAt(tl, 1e9)).toEqual([48.008, 25]);
    expect(tl.gaps).toEqual([[0, 2000]]);
    expect(inGap(tl, 1000)).toBe(true);
    expect(inGap(tl, 2000)).toBe(false);
  });
  it('splits the route at the drone', () => {
    const { flown, ahead } = splitTrack(tl, 5000);
    expect(flown).toHaveLength(2);
    expect(flown[1]![0]).toBeCloseTo(48.003, 6);
    expect(ahead[0]).toEqual(flown[1]);
    expect(ahead.slice(1)).toEqual([[48.004, 25], [48.008, 25]]);
  });
  it('steps one record back and forward', () => {
    expect(stepRecord(tl, 3000, 1)).toBe(4000);
    expect(stepRecord(tl, 3500, 1)).toBe(4000);
    expect(stepRecord(tl, 3000, -1)).toBe(2000);
    expect(stepRecord(tl, 0, -1)).toBe(0);
    expect(stepRecord(tl, 10000, 1)).toBe(10000);
  });
  it('shows UTC from the first time-valid record, back-dated before it', () => {
    expect(clockAt(tl, 2000)).toBe('2026-12-18T12:26:58Z'.slice(11));
    expect(clockAt(tl, 0)).toBe('12:26:56Z');
    seq = 0;
    expect(clockAt(buildTimeline([rec(REC_OBS, 0)]), 0)).toBeNull();
  });
  it('formats elapsed time', () => {
    expect(elapsedStr(0)).toBe('0:00');
    expect(elapsedStr(102_400)).toBe('1:42');
    expect(elapsedStr(3_725_000)).toBe('1:02:05');
  });
  it('handles an empty or one-record session', () => {
    expect(buildTimeline([]).duration).toBe(0);
    seq = 0;
    expect(buildTimeline([rec(REC_OBS, 5)]).duration).toBe(0);
  });
});

describe('PrefixAggregator', () => {
  it('matches aggregate() over the same records, forward and back', () => {
    const recs = buildTimeline(flight()).recs;
    const p = new PrefixAggregator(recs);
    for (const n of [0, 2, 3, 7, 4, 1, 7]) expect(p.at(n)).toEqual(aggregate(recs.slice(0, n)));
  });
});

describe('PlaybackClock', () => {
  it('starts at the end, restarts from 0 on play, clamps seeks and steps speed', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const c = new PlaybackClock(10000);
    expect(c.get()).toMatchObject({ t: 10000, playing: false, speed: 4 });
    c.play();
    expect(c.get()).toMatchObject({ t: 0, playing: true });
    c.seek(-5);
    expect(c.get().t).toBe(0);
    c.skip(20000);
    expect(c.get().t).toBe(10000);
    c.stepSpeed(1);
    expect(c.get().speed).toBe(8);
    c.stepSpeed(-1);
    c.stepSpeed(-1);
    expect(c.get().speed).toBe(2);
    c.destroy();
    vi.unstubAllGlobals();
  });
});
