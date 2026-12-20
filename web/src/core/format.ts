// Display names for the numeric codes in records and /api/live/aps
// (docs/session-format.md). Same tables as tools/svy.py.

/** Auth codes; names match SVY_AUTH_* in svy_record.h. */
export const AUTH = {
  OPEN: 0, WEP: 1, WPA_PSK: 2, WPA2_PSK: 3, WPA_WPA2_PSK: 4, WPA2_ENT: 5, WPA3_PSK: 6,
  WPA2_WPA3_PSK: 7, WAPI_PSK: 8, OWE: 9, WPA3_ENT: 10, WPA2_WPA3_ENT: 11, WPA_ENT: 12,
  DPP: 13, OTHER: 255,
} as const;
type AuthCode = (typeof AUTH)[keyof typeof AUTH];

export const AUTH_NAMES: Record<AuthCode, string> = {
  0: 'OPEN', 1: 'WEP', 2: 'WPA-PSK', 3: 'WPA2-PSK', 4: 'WPA/WPA2-PSK', 5: 'WPA2-EAP',
  6: 'WPA3-SAE', 7: 'WPA2-PSK/WPA3-SAE', 8: 'WAPI-PSK', 9: 'OWE', 10: 'WPA3-EAP',
  11: 'WPA2/WPA3-EAP', 12: 'WPA-EAP', 13: 'DPP', 255: 'UNKNOWN',
};

export const CIPHER_NAMES: Record<number, string> = {
  0: 'NONE', 1: 'WEP40', 2: 'WEP104', 3: 'TKIP', 4: 'CCMP', 5: 'TKIP+CCMP', 6: 'CMAC128',
  7: 'SMS4', 8: 'GCMP', 9: 'GCMP256', 10: 'GMAC128', 11: 'GMAC256', 15: 'UNKNOWN',
};

const PHY_BITS: [number, string][] = [
  [0x01, 'b'], [0x02, 'g'], [0x04, 'n'], [0x08, 'LR'], [0x10, 'ax'], [0x40, 'a'], [0x80, 'ac'],
];
export const PHY_WPS = 0x20;

/** `a` comes from the device: newer firmware may send a code not listed here. */
export const authName = (a: number): string => (AUTH_NAMES as Record<number, string>)[a] ?? '?';

export function cipherStr(c: number): string {
  return `${CIPHER_NAMES[c & 0xf] ?? '?'}/${CIPHER_NAMES[c >> 4] ?? '?'}`;
}

export function phyStr(phy: number): string {
  return PHY_BITS.filter(([bit]) => (phy & bit) !== 0).map(([, n]) => n).join('');
}

/** Security class for colouring: open < weak (WEP/WPA1) < ok. */
export function authClass(a: number): 'open' | 'weak' | 'ok' {
  if (a === AUTH.OPEN) return 'open';
  if (a === AUTH.WEP || a === AUTH.WPA_PSK) return 'weak';
  return 'ok';
}

export function bytesStr(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function utcStr(unixS: number): string {
  if (!unixS) return '—';
  return new Date(unixS * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, 'Z');
}

/** UTC calendar date, `YYYY-MM-DD`. */
export function utcDateStr(unixS: number): string {
  if (!unixS) return '—';
  return new Date(unixS * 1000).toISOString().slice(0, 10);
}

/** UTC time of day, `HH:MM` (no zone suffix: the column header says UTC). */
export function utcTimeStr(unixS: number): string {
  if (!unixS) return '—';
  return new Date(unixS * 1000).toISOString().slice(11, 16);
}

/** UTC time of day, `HH:MM:SS`, from unix milliseconds. */
export function utcClockStr(unixMs: number): string {
  return new Date(unixMs).toISOString().slice(11, 19);
}

export const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Whole seconds as hours, minutes and seconds; negative counts as 0. */
export function hms(totalS: number): { h: number; m: number; s: number } {
  const t = Math.max(0, Math.floor(totalS));
  return { h: Math.floor(t / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 };
}

/** Uptime style: `5m03s`, or `1h05m` from an hour. */
export function durationStr(ms: number): string {
  const { h, m, s } = hms(ms / 1000);
  return h > 0 ? `${h}h${pad2(m)}m` : `${m}m${pad2(s)}s`;
}

/** Player style: `m:ss`, or `h:mm:ss` from an hour. */
export function elapsedStr(ms: number): string {
  const { h, m, s } = hms(ms / 1000);
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
}

/** Session clock, `HH:MM:SS` (hours keep counting past 99). */
export function clockStr(totalS: number): string {
  const { h, m, s } = hms(totalS);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

/** Local time for file names: `20261218-143205`. */
export function fileStamp(d = new Date()): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

/** A position as `lat, lon` (5 decimals is about 1.1 m). */
export function latLonStr(lat: number, lon: number, digits = 5, sep = ', '): string {
  return `${lat.toFixed(digits)}${sep}${lon.toFixed(digits)}`;
}
