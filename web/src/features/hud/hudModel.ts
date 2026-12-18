// Pure mapping from device status to what the HUD shows (labels + tones).

import type { GpsStatus, Link, RecState, Status } from '@/core/api';
import { bytesStr } from '@/core/format';
import { formatAccuracy, hdopAccuracyM, hdopQuality } from '@/core/status-events';
import type { IconName, Tone } from '@/shared/ui';

const GPS_TONE: Record<GpsStatus, Tone> = { fix: 'ok', no_fix: 'warn', stale: 'caution', not_present: 'err' };
const GPS_LABEL: Record<GpsStatus, string> = { fix: 'FIX', no_fix: 'NO FIX', stale: 'STALE', not_present: 'NO GPS' };
const GPS_TITLE: Record<GpsStatus, string> = { fix: 'fix', no_fix: 'no fix', stale: 'stale (no new position)', not_present: 'not detected' };
const REC_TONE: Record<RecState, Tone> = {
  recording: 'err', off: 'muted', no_key: 'caution', no_time: 'warn', full: 'caution', error: 'err',
};
const REC_LABEL: Record<RecState, string> = {
  recording: 'REC', off: 'REC OFF', no_key: 'NO KEY', no_time: 'WAIT TIME', full: 'FULL', error: 'REC ERR',
};
const LINK_TITLE: Record<Link, string> = {
  usb: 'USB: full access (click to disconnect)',
  mock: 'mock device (click to disconnect)',
  ble: 'Bluetooth: status and control only (click to disconnect)',
  connecting: 'connecting…',
  down: 'not connected',
};

export const isOffline = (link: Link): boolean => link === 'down' || link === 'connecting';

export function linkView(link: Link): { icon: IconName; tone: Tone; title: string } {
  return {
    icon: link === 'ble' ? 'bluetooth' : isOffline(link) ? 'plugOff' : 'usb',
    tone: link === 'usb' || link === 'mock' ? 'ok' : link === 'ble' ? 'warn' : 'err',
    title: LINK_TITLE[link],
  };
}

/** GPS cell. With a fix the colour says so and no label is shown; the other
 *  states keep a short label, as colour alone can't tell them apart. The
 *  accuracy (from HDOP) is shown only with a fix. */
export function gpsView(s: Status) {
  const g = s.gps;
  const fix = g.status === 'fix';
  const sats = `${g.sats} ${g.sats === 1 ? 'sat' : 'sats'}`;
  const accM = hdopAccuracyM(g.hdop);
  const hq = hdopQuality(g.hdop);
  const acc: { text: string; tone: Tone } | null = fix && accM !== null ? { text: formatAccuracy(accM), tone: hq.tone } : null;
  const hdopText = g.hdop === null ? 'HDOP unknown' : `HDOP ${g.hdop.toFixed(1)} (${hq.label})${accM !== null ? `, about ${formatAccuracy(accM)}` : ''}`;
  return {
    tone: GPS_TONE[g.status],
    label: fix ? '' : GPS_LABEL[g.status],
    sats,
    acc,
    title: `GPS ${GPS_TITLE[g.status]} · ${g.sats} satellite${g.sats === 1 ? '' : 's'} · ${hdopText} · open Status`,
    sub: g.has_position ? `${g.lat.toFixed(5)} ${g.lon.toFixed(5)}` : 'no position yet',
    stale: !fix,
  };
}

export function recView(s: Status) {
  const r = s.rec;
  return {
    tone: REC_TONE[r.state],
    main: REC_LABEL[r.state],
    /** Recording: the ring blinks red (like the record FAB on the map) with
     *  the session number inside, then REC and the session clock. */
    on: r.state === 'recording',
    sub: r.state === 'recording' ? `#${r.session} ${r.records} rec` : r.kid ? `key ${r.kid.slice(0, 6)}` : 'no key',
    title: r.state === 'recording'
      ? `recording session #${r.session}: ${r.records} records sealed so far${r.elapsed_s === undefined ? ' (Bluetooth: the clock counts from when this app first saw the session)' : ''}`
      : r.kid
        ? `new sessions are sealed to owner key ${r.kid} (the key id, not the key); only that key's .svykey file opens them`
        : 'no owner key on the payload: recording is off until one is set',
  };
}

/** Session clock as HH:MM:SS (hours keep counting past 99). */
export function clockStr(totalS: number): string {
  const t = Math.max(0, Math.floor(totalS));
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
}

/** Storage use in percent; BLE sends whole percent only (total = 100). */
export const storagePct = (s: Status): number => (s.storage.total > 0 ? (100 * s.storage.used) / s.storage.total : 0);

const storageTone = (pct: number): Tone | null => (pct >= 98 ? 'err' : pct >= 90 ? 'caution' : pct >= 75 ? 'warn' : null);

/** Storage cell: a ring with % used, then free space and the total. Over BLE
 *  only the percent arrives, so the text falls back to percent free. */
export function storageView(s: Status) {
  const pct = storagePct(s);
  const tone = storageTone(pct);
  if (s.storage.total <= 0) return { pct, tone, main: '— free', sub: 'no storage', title: 'storage not mounted' };
  if (s.partial) {
    return { pct, tone, main: `${Math.round(100 - pct)}% free`, sub: 'storage', title: `storage ${pct.toFixed(0)}% used (exact size over USB)` };
  }
  const { total, used } = s.storage;
  return {
    pct, tone,
    main: `${bytesStr(total - used)} free`,
    sub: `of ${bytesStr(total)}`,
    title: `storage: ${bytesStr(used)} used of ${bytesStr(total)} (${pct.toFixed(1)}%)`,
  };
}
