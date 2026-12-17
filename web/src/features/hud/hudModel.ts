// Pure mapping from device status to what the HUD shows (labels + tones).

import type { GpsStatus, Link, RecState, Status } from '@/core/api';
import type { IconName, Tone } from '@/shared/ui';

const GPS_TONE: Record<GpsStatus, Tone> = { fix: 'ok', no_fix: 'warn', stale: 'caution', not_present: 'err' };
const GPS_LABEL: Record<GpsStatus, string> = { fix: 'FIX', no_fix: 'NO FIX', stale: 'STALE', not_present: 'NO GPS' };
const REC_TONE: Record<RecState, Tone> = {
  recording: 'ok', off: 'muted', no_key: 'caution', no_time: 'warn', full: 'caution', error: 'err',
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

export function gpsView(s: Status) {
  const g = s.gps;
  return {
    tone: GPS_TONE[g.status],
    main: `${GPS_LABEL[g.status]} ${g.sats}sat${g.hdop !== null ? ` ${g.hdop.toFixed(1)}` : ''}`,
    sub: g.has_position ? `${g.lat.toFixed(5)} ${g.lon.toFixed(5)}` : 'no position yet',
    stale: g.status !== 'fix',
  };
}

export function recView(s: Status) {
  const r = s.rec;
  return {
    tone: REC_TONE[r.state],
    main: REC_LABEL[r.state],
    sub: r.state === 'recording' ? `#${r.session} ${r.records} rec` : r.kid ? `key ${r.kid.slice(0, 6)}` : 'no key',
  };
}

/** Storage use in percent; BLE sends whole percent only (total = 100). */
export const storagePct = (s: Status): number => (s.storage.total > 0 ? (100 * s.storage.used) / s.storage.total : 0);
