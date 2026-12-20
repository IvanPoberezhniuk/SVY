// BLE Status (20 B) and AP feed records (docs/ble-gatt.md) -> the same
// shapes the USB API returns, with the fields BLE doesn't carry defaulted.

import type { ApRow } from '../survey/aggregate';
import type { GpsStatus, RecState, Status } from '../api';
import { macStr } from '../crypto/bytes';

export const BLE_SVC = '5f6d0001-8a3c-4b8e-9b6e-2f1c7d5a9e10';
export const BLE_STATUS = '5f6d0002-8a3c-4b8e-9b6e-2f1c7d5a9e10';
export const BLE_CONTROL = '5f6d0003-8a3c-4b8e-9b6e-2f1c7d5a9e10';
export const BLE_FEED = '5f6d0004-8a3c-4b8e-9b6e-2f1c7d5a9e10';

export const OP = { SCAN_START: 0x01, SCAN_STOP: 0x02, NEW_SESS: 0x05, CLOSE_SESS: 0x06, MARK: 0x07 } as const;

const GPS: GpsStatus[] = ['not_present', 'no_fix', 'fix', 'stale'];
const REC: RecState[] = ['off', 'recording', 'no_key', 'no_time', 'full', 'error'];

const F_SCANNING = 0x01;
const F_USB_HOST = 0x04;
const F_KEY_SET = 0x08;
const F_SURVEY_FULL = 0x10;

// AP feed record flags: a separate byte that reuses the status bit values.
const AP_F_HIDDEN = 0x01;
const AP_F_HAS_BEST = 0x02;
const AP_F_SSID_CUT = 0x04;

export function decodeBleStatus(v: DataView): Status | null {
  if (v.byteLength < 20 || v.getUint8(0) !== 1) return null;
  const flags = v.getUint8(3);
  const lat = v.getInt32(4, true) / 1e7;
  const lon = v.getInt32(8, true) / 1e7;
  const hdop = v.getUint16(14, true);
  const gps = GPS[v.getUint8(1)] ?? 'not_present';
  const storagePct = v.getUint8(16);
  return {
    fw: '(BLE)',
    uptime_ms: 0,
    heap_free: 0,
    psram_free: 0,
    partial: true,
    gps: {
      status: gps, has_position: lat !== 0 || lon !== 0, lat, lon, alt_m: 0, sats: v.getUint8(2),
      hdop: hdop === 0xffff ? null : hdop / 100, speed_kmh: 0, course_deg: 0, utc: null, time_valid: false,
      sentences: 0, errors: 0, overflows: 0,
    },
    scan: {
      run: (flags & F_SCANNING) !== 0, mode: 'passive', channel: 0, sweeps: 0, obs: 0, last_sweep_ms: 0,
      errors: 0, overflow: 0,
    },
    survey: { aps: v.getUint16(12, true), seq: 0, capacity: 0, dropped: 0, full: (flags & F_SURVEY_FULL) !== 0 },
    rec: {
      state: REC[v.getUint8(17)] ?? 'error', session: v.getUint16(18, true), records: 0, bytes: 0, chunks: 0,
      kid: (flags & F_KEY_SET) !== 0 ? 'set' : null,
    },
    storage: { total: 100, used: storagePct },
    link: { usb: (flags & F_USB_HOST) !== 0, rx_frames: 0, rx_errors: 0 },
    ble: { on: true, connected: true },
  };
}

const utf8 = new TextDecoder('utf-8', { fatal: false });

export function decodeBleAp(v: DataView): ApRow | null {
  if (v.byteLength < 26 || v.getUint8(0) !== 1) return null;
  const flags = v.getUint8(10);
  const ssidLen = Math.min(v.getUint8(25), v.byteLength - 26);
  const ssid = utf8.decode(new Uint8Array(v.buffer, v.byteOffset + 26, ssidLen));
  const best: [number, number] | null = (flags & AP_F_HAS_BEST) !== 0
    ? [v.getInt32(17, true) / 1e7, v.getInt32(21, true) / 1e7] : null;
  return {
    bssid: macStr(new Uint8Array(v.buffer, v.byteOffset + 1, 6)),
    ssid: (flags & AP_F_SSID_CUT) !== 0 ? `${ssid}…` : ssid,
    hidden: (flags & AP_F_HIDDEN) !== 0,
    ch: v.getUint8(8),
    auth: v.getUint8(9),
    cipher: 0,
    phy: 0,
    rssi: v.getInt8(7),
    n: v.getUint16(11, true),
    first: 0,
    last: v.getUint32(13, true),
    best,
    est: best,                    // no centroid over BLE: the strongest sighting
  };
}
