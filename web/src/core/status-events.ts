// Turns two consecutive device statuses into human-readable events ("GPS:
// no fix -> fix", "satellites  5", "device rebooted"), so the Status view
// can show a timeline of what changed during a connection. Pure: the store
// stamps the time.

import type { GpsStatus, RecState, Status } from './api';
import { latLonStr } from './format';

export type EventTone = 'ok' | 'warn' | 'caution' | 'err' | 'muted';

export interface StatusEvent {
  text: string;
  tone: EventTone;
}

/** Rejected NMEA lines within one status interval that count as a burst. */
const NMEA_ERR_BURST = 10;

const GPS_NAME: Record<GpsStatus, string> = { fix: 'fix', no_fix: 'no fix', stale: 'stale', not_present: 'not present' };
const GPS_TONE: Record<GpsStatus, EventTone> = { fix: 'ok', no_fix: 'warn', stale: 'caution', not_present: 'err' };
const REC_TONE: Record<RecState, EventTone> = {
  recording: 'ok', off: 'muted', no_key: 'caution', no_time: 'warn', full: 'caution', error: 'err',
};

/** Events for the change from `prev` to `next`; `prev` null = first status of a connection. */
export function statusEvents(prev: Status | null, next: Status): StatusEvent[] {
  const g = next.gps;
  if (prev === null) {
    return [{
      text: `first status: GPS ${GPS_NAME[g.status]}, ${g.sats} sats, scan ${next.scan.run ? 'on' : 'off'}, rec ${next.rec.state}`,
      tone: GPS_TONE[g.status],
    }];
  }
  const out: StatusEvent[] = [];
  const p = prev.gps;
  // BLE statuses carry no uptime (0): only compare real ones.
  if (!next.partial && !prev.partial && next.uptime_ms < prev.uptime_ms) {
    out.push({ text: 'device rebooted (uptime went back)', tone: 'err' });
  }
  if (g.status !== p.status) {
    out.push({ text: `GPS ${GPS_NAME[p.status]} -> ${GPS_NAME[g.status]}`, tone: GPS_TONE[g.status] });
  }
  if (g.sats !== p.sats) {
    // Only the new count, two wide so the numbers line up; the tone says up or down.
    out.push({ text: `satellites ${String(g.sats).padStart(2)}`, tone: g.sats > p.sats ? 'ok' : 'warn' });
  }
  if (g.time_valid !== p.time_valid) {
    out.push({ text: g.time_valid ? `GPS time valid (${g.utc ?? '?'})` : 'GPS time lost', tone: g.time_valid ? 'ok' : 'warn' });
  }
  if (g.has_position && !p.has_position) {
    out.push({ text: `first position ${latLonStr(g.lat, g.lon)}`, tone: 'ok' });
  }
  if (g.err && p.err) {
    // Lines cut by UBX binary are not events (old firmware leaves the
    // module's factory UBX output on; new firmware turns it off): only corrupt (checksum) and rejected (format) sentences are events.
    const bad = g.err.checksum - p.err.checksum;
    const fmt = g.err.format - p.err.format;
    if (bad > 0 && (p.err.checksum === 0 || bad >= NMEA_ERR_BURST)) {
      out.push({ text: `NMEA checksum errors +${bad} (total ${g.err.checksum})`, tone: 'caution' });
    }
    if (fmt > 0) {
      out.push({ text: `NMEA sentences rejected +${fmt}, last: ${g.last_bad ?? '?'}`, tone: 'err' });
    }
  } else {
    // Older firmware: one total. Log the first error and bursts only.
    const nmeaErr = g.errors - p.errors;
    if (nmeaErr > 0 && (p.errors === 0 || nmeaErr >= NMEA_ERR_BURST)) {
      out.push({ text: `NMEA checksum/parse errors +${nmeaErr} (total ${g.errors})`, tone: 'caution' });
    }
  }
  if (g.overflows > p.overflows) out.push({ text: `GPS UART overflows +${g.overflows - p.overflows}`, tone: 'err' });
  if (next.scan.run !== prev.scan.run) {
    out.push({ text: `scanner ${next.scan.run ? 'started' : 'stopped'}`, tone: next.scan.run ? 'ok' : 'muted' });
  }
  if (next.scan.errors > prev.scan.errors) {
    out.push({ text: `scan errors +${next.scan.errors - prev.scan.errors}`, tone: 'caution' });
  }
  if (next.survey.full && !prev.survey.full) out.push({ text: 'survey table full', tone: 'caution' });
  if (next.rec.state !== prev.rec.state) {
    const sess = next.rec.state === 'recording' ? ` (session #${next.rec.session})` : '';
    out.push({ text: `recording ${prev.rec.state} -> ${next.rec.state}${sess}`, tone: REC_TONE[next.rec.state] });
  }
  if (next.ble.connected !== prev.ble.connected && !next.partial) {
    out.push({ text: `Bluetooth client ${next.ble.connected ? 'connected' : 'disconnected'}`, tone: 'muted' });
  }
  if (next.link.rx_errors > prev.link.rx_errors) {
    out.push({ text: `USB frame errors +${next.link.rx_errors - prev.link.rx_errors}`, tone: 'caution' });
  }
  return out;
}

/** NMEA sentences per second between two USB statuses, null if unknown. */
export function nmeaRate(prev: Status | null, next: Status, dtMs: number): number | null {
  if (prev === null || next.partial || prev.partial || dtMs <= 0) return null;
  const d = next.gps.sentences - prev.gps.sentences;
  return d < 0 ? null : (1000 * d) / dtMs;
}

/** Plain-language HDOP quality (lower is better). */
export function hdopQuality(hdop: number | null): { label: string; tone: EventTone } {
  if (hdop === null) return { label: 'unknown', tone: 'muted' };
  if (hdop <= 1) return { label: 'excellent', tone: 'ok' };
  if (hdop <= 2) return { label: 'good', tone: 'ok' };
  if (hdop <= 5) return { label: 'moderate', tone: 'warn' };
  if (hdop <= 10) return { label: 'fair', tone: 'caution' };
  return { label: 'poor', tone: 'err' };
}

/** Rough horizontal error per unit of HDOP, in metres (typical consumer
 *  receiver UERE). An estimate, not a measured accuracy. */
export const HDOP_UERE_M = 2.5;

/** Estimated horizontal accuracy in metres, null if HDOP is unknown. */
export const hdopAccuracyM = (hdop: number | null): number | null => (hdop === null ? null : HDOP_UERE_M * hdop);

/** "±2 m" under 10 m, "±20 m" (nearest 5 m) above, ">±100 m" past 100 m. */
export function formatAccuracy(m: number): string {
  if (m > 100) return '>±100 m';
  return `±${m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5} m`;
}

/** What to do about the GPS right now, given its status and the NMEA rate.
 *  `fixMode` (GSA: 2 = 2D, 3 = 3D; USB only) names the fix when known. */
export function gpsHint(s: Status, rate: number | null, fixMode?: number): { text: string; tone: EventTone } {
  const dim = fixMode === 2 ? '2D ' : fixMode === 3 ? '3D ' : '';
  const g = s.gps;
  if (g.status === 'not_present' || (rate === 0 && g.sentences === 0)) {
    return {
      text: 'No NMEA from the GPS. Check power (5 V), TX->GPIO16 / RX->GPIO15, and 115200 baud.',
      tone: 'err',
    };
  }
  if (rate === 0) return { text: 'NMEA stopped arriving. Check the GPS cable and power.', tone: 'err' };
  if (g.status === 'stale') return { text: 'Fix is stale: the GPS stopped reporting a position.', tone: 'caution' };
  if (g.status === 'no_fix') {
    return {
      text: g.sats === 0
        ? 'No satellites yet: needs open sky, cold start 1-5 min.'
        : `${g.sats} satellite(s), no fix yet (needs 4+): give it open sky.`,
      tone: 'warn',
    };
  }
  if (g.sats < 6 || (g.hdop !== null && g.hdop > 2)) {
    return { text: `Weak ${dim}fix: few satellites or high HDOP.`, tone: 'warn' };
  }
  return { text: `Good ${dim}fix.`, tone: 'ok' };
}
