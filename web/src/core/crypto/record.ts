// 80-byte record codec (docs/session-format.md, "Record"). Mirrors
// firmware/components/svy_record and tools/svy.py Record.

export const RECORD_SIZE = 80;
export const REC_OBS = 1;
export const REC_TRACK = 2;
export const REC_MARK = 3;

export const F_POS_VALID = 0x01;
export const F_POS_INTERP = 0x02;
export const F_HIDDEN = 0x04;
export const F_TIME_VALID = 0x08;
export const F_ACTIVE = 0x10;

export const HDOP_UNKNOWN = 0xffff;

export interface SvyRecord {
  type: number;
  flags: number;
  channel: number;
  rssi: number;
  unixS: number;
  ms: number;
  auth: number;
  cipher: number;
  phy: number;
  sats: number;
  second: number;
  latE7: number;
  lonE7: number;
  altDm: number;
  hdopCenti: number;
  speedDkmh: number;
  bssid: Uint8Array;
  courseCdeg: number;
  ssid: Uint8Array;
  uptimeMs: number;
  seq: number;
}

export class MalformedRecordError extends Error {}

export function decodeRecord(buf: Uint8Array, offset = 0): SvyRecord {
  if (buf.length - offset < RECORD_SIZE) throw new MalformedRecordError('short record');
  const v = new DataView(buf.buffer, buf.byteOffset + offset, RECORD_SIZE);
  const type = v.getUint8(0);
  const ssidLen = v.getUint8(14);
  if ((type !== REC_OBS && type !== REC_TRACK && type !== REC_MARK) || ssidLen > 32) {
    throw new MalformedRecordError(`malformed record type=${type} ssid_len=${ssidLen}`);
  }
  const at = buf.byteOffset + offset;
  return {
    type,
    flags: v.getUint8(1),
    channel: v.getUint8(2),
    rssi: v.getInt8(3),
    unixS: v.getUint32(4, true),
    ms: v.getUint16(8, true),
    auth: v.getUint8(10),
    cipher: v.getUint8(11),
    phy: v.getUint8(12),
    sats: v.getUint8(13),
    second: v.getUint8(15),
    latE7: v.getInt32(16, true),
    lonE7: v.getInt32(20, true),
    altDm: v.getInt32(24, true),
    hdopCenti: v.getUint16(28, true),
    speedDkmh: v.getUint16(30, true),
    bssid: new Uint8Array(buf.buffer.slice(at + 32, at + 38)),
    courseCdeg: v.getUint16(38, true),
    ssid: new Uint8Array(buf.buffer.slice(at + 40, at + 40 + ssidLen)),
    uptimeMs: v.getUint32(72, true),
    seq: v.getUint32(76, true),
  };
}

export const posValid = (r: SvyRecord): boolean => (r.flags & F_POS_VALID) !== 0;
export const timeValid = (r: SvyRecord): boolean => (r.flags & F_TIME_VALID) !== 0;
export const lat = (r: SvyRecord): number => r.latE7 / 1e7;
export const lon = (r: SvyRecord): number => r.lonE7 / 1e7;

export function bssidStr(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(':');
}

const utf8Lenient = new TextDecoder('utf-8', { fatal: false });

/** Display form of raw SSID bytes; invalid UTF-8 becomes U+FFFD. */
export function ssidStr(b: Uint8Array): string {
  return utf8Lenient.decode(b);
}

export function isoTime(r: SvyRecord): string {
  if (!timeValid(r)) return '';
  const d = new Date(r.unixS * 1000 + r.ms);
  return d.toISOString();
}
