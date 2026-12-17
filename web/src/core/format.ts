// Display names for the numeric codes in records and /api/live/aps
// (docs/session-format.md). Same tables as tools/svy.py.

export const AUTH_NAMES: Record<number, string> = {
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

export const authName = (a: number): string => AUTH_NAMES[a] ?? '?';

export function cipherStr(c: number): string {
  return `${CIPHER_NAMES[c & 0xf] ?? '?'}/${CIPHER_NAMES[c >> 4] ?? '?'}`;
}

export function phyStr(phy: number): string {
  return PHY_BITS.filter(([bit]) => (phy & bit) !== 0).map(([, n]) => n).join('');
}

/** Security class for colouring: open < weak (WEP/WPA1) < ok. */
export function authClass(a: number): 'open' | 'weak' | 'ok' {
  if (a === 0) return 'open';
  if (a === 1 || a === 2) return 'weak';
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

export function durationStr(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m${String(sec).padStart(2, '0')}s`;
}
