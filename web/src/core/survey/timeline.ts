// Session playback timeline. The axis is the device's uptime_ms, which every
// record carries and which only runs forward within a session (a session
// never spans a reboot); GPS time (unixS/ms) is valid only after a fix, so
// it is used for the clock display, never for ordering. Pure: no DOM.

import { lat, lon, posValid, REC_MARK, REC_OBS, REC_TRACK, timeValid, type SvyRecord } from '../crypto/record';
import { Aggregator, type ApRow, type LatLon } from './aggregate';

/** Activity graph resolution: bins across the whole session. */
export const ACTIVITY_BINS = 120;

export interface Timeline {
  /** Records in session order (seq). */
  recs: SvyRecord[];
  /** Per record: ms since the first record, never decreasing. */
  t: Float64Array;
  /** Session length, ms (0 with fewer than two records). */
  duration: number;
  /** Route points (REC_TRACK with a position) and their times, for the map. */
  track: { t: number; pos: LatLon }[];
  /** Every record with a position, for the drone position between them. */
  path: { t: number; pos: LatLon }[];
  /** REC_MARK times: chapter ticks on the bar. */
  marks: number[];
  /** Spans without a position fix, [from, to] ms. */
  gaps: [number, number][];
  /** Per record: distinct APs seen up to and including it. */
  seen: Uint32Array;
  /** New APs per bin, ACTIVITY_BINS bins over the duration. */
  activity: number[];
  /** UTC ms at t = 0, from the first time-valid record; null without GPS time. */
  utc0: number | null;
}

export function buildTimeline(records: readonly SvyRecord[]): Timeline {
  const recs = [...records].sort((a, b) => a.seq - b.seq);
  const t = new Float64Array(recs.length);
  const u0 = recs[0]?.uptimeMs ?? 0;
  let prev = 0;
  recs.forEach((r, i) => {
    // Wrap-safe (uptime_ms wraps after 49.7 days); never backwards.
    prev = Math.max(prev, (r.uptimeMs - u0) >>> 0);
    t[i] = prev;
  });
  const duration = recs.length > 1 ? t[recs.length - 1]! : 0;

  const track: Timeline['track'] = [];
  const path: Timeline['path'] = [];
  const marks: number[] = [];
  const gaps: [number, number][] = [];
  const activity = new Array<number>(ACTIVITY_BINS).fill(0);
  const seenSet = new Set<string>();
  const seen = new Uint32Array(recs.length);
  let utc0: number | null = null;
  let gapFrom: number | null = null;

  recs.forEach((r, i) => {
    const ti = t[i]!;
    if (utc0 === null && timeValid(r)) utc0 = r.unixS * 1000 + r.ms - ti;
    if (r.type === REC_MARK) marks.push(ti);
    if (posValid(r)) {
      const pos: LatLon = [lat(r), lon(r)];
      path.push({ t: ti, pos });
      if (r.type === REC_TRACK) track.push({ t: ti, pos });
      if (gapFrom !== null) {
        if (ti > gapFrom) gaps.push([gapFrom, ti]);
        gapFrom = null;
      }
    } else if (gapFrom === null) {
      gapFrom = ti;
    }
    if (r.type === REC_OBS) {
      const key = r.bssid.join(',');
      if (!seenSet.has(key)) {
        seenSet.add(key);
        const bin = duration > 0 ? Math.min(ACTIVITY_BINS - 1, Math.floor((ti / duration) * ACTIVITY_BINS)) : 0;
        activity[bin]! += 1;
      }
    }
    seen[i] = seenSet.size;
  });
  if (gapFrom !== null && duration > gapFrom) gaps.push([gapFrom, duration]);

  return { recs, t, duration, track, path, marks, gaps, seen, activity, utc0 };
}

/** Distinct APs seen by `ms`. */
export function seenAt(tl: Timeline, ms: number): number {
  const n = countAt(tl, ms);
  return n > 0 ? tl.seen[n - 1]! : 0;
}

/** Number of records at or before `ms` (0 before the first). */
export function countAt(tl: Timeline, ms: number): number {
  let lo = 0;
  let hi = tl.t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tl.t[mid]! <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the first point after `ms` in a time-sorted list. */
function after(pts: { t: number }[], ms: number): number {
  let lo = 0;
  let hi = pts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]!.t <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Drone position at `ms`, linear between the positions around it; null
 *  before the first fix. After the last fix it stays there. */
export function posAt(tl: Timeline, ms: number): LatLon | null {
  const i = after(tl.path, ms);
  if (i === 0) return null;
  const a = tl.path[i - 1]!;
  const b = tl.path[i];
  if (!b || b.t === a.t) return a.pos;
  const k = (ms - a.t) / (b.t - a.t);
  return [a.pos[0] + (b.pos[0] - a.pos[0]) * k, a.pos[1] + (b.pos[1] - a.pos[1]) * k];
}

/** True when `ms` falls in a span without a position fix. */
export const inGap = (tl: Timeline, ms: number): boolean => tl.gaps.some(([a, b]) => ms >= a && ms < b);

/** The route split at `ms`: flown (ends at the drone) and ahead (starts there). */
export function splitTrack(tl: Timeline, ms: number): { flown: LatLon[]; ahead: LatLon[] } {
  const i = after(tl.track, ms);
  const here = posAt(tl, ms);
  const flown = tl.track.slice(0, i).map((p) => p.pos);
  const ahead = tl.track.slice(i).map((p) => p.pos);
  if (here && i > 0) {
    flown.push(here);
    ahead.unshift(here);
  }
  return { flown, ahead };
}

/** Time of the record before / after `ms` (frame step); clamps at the ends. */
export function stepRecord(tl: Timeline, ms: number, dir: -1 | 1): number {
  if (tl.t.length === 0) return 0;
  if (dir > 0) {
    const i = countAt(tl, ms);
    return i < tl.t.length ? tl.t[i]! : tl.duration;
  }
  // Last record strictly before ms.
  let lo = 0;
  let hi = tl.t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tl.t[mid]! < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? tl.t[lo - 1]! : 0;
}

/** m:ss, or h:mm:ss from an hour. */
export function elapsedStr(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** UTC wall clock at `ms` (HH:MM:SSZ), or null without GPS time. */
export function clockAt(tl: Timeline, ms: number): string | null {
  if (tl.utc0 === null) return null;
  return `${new Date(tl.utc0 + ms).toISOString().slice(11, 19)}Z`;
}

/** The AP rows as of the first `n` records. Moving forward adds only the new
 *  records; moving back rebuilds from the start. */
export class PrefixAggregator {
  private agg = new Aggregator();
  private n = 0;
  private cache: { n: number; rows: ApRow[] } | null = null;

  constructor(private readonly recs: readonly SvyRecord[]) {}

  at(n: number): ApRow[] {
    const k = Math.max(0, Math.min(n, this.recs.length));
    if (this.cache?.n === k) return this.cache.rows;
    if (k < this.n) {
      this.agg = new Aggregator();
      this.n = 0;
    }
    for (; this.n < k; this.n++) this.agg.add(this.recs[this.n]!);
    this.cache = { n: k, rows: this.agg.rows() };
    return this.cache.rows;
  }
}
