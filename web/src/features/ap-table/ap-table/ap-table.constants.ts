import { authName } from '@/core/format';
import { apPos, type ApRow } from '@/core/survey/aggregate';

export type SortKey = 'ssid' | 'bssid' | 'ch' | 'auth' | 'rssi' | 'n' | 'last' | 'pos';

/** AP position as "lat, lon" at 5 decimals (about 1.1 m), or null when no
 *  sighting of it had a GPS fix. Centroid first, else the best sighting. */
export function posStr(ap: ApRow): string | null {
  const p = apPos(ap);
  return p ? `${p[0].toFixed(5)}, ${p[1].toFixed(5)}` : null;
}

/** `ch`: the widest value the column can hold, in characters (the table
 *  font is monospace). Columns are sized for it up front, so the table keeps
 *  one width whatever the rows or the filter. SSID is capped at 20 (longer
 *  names end in "…", full name in the tooltip). Text is right-aligned except
 *  `left` columns (every header carries a fixed-width sort icon, so labels
 *  never shift); `num` columns sort high-to-low first. */
export const COLUMNS: { key: SortKey; label: string; ch: number; num?: boolean; left?: boolean }[] = [
  { key: 'ssid', label: 'SSID', ch: 20, left: true },
  { key: 'bssid', label: 'BSSID', ch: 17 },        // aa:bb:cc:dd:ee:ff
  { key: 'ch', label: 'Ch', ch: 2, num: true },
  { key: 'auth', label: 'Security', ch: 17 },      // WPA2-PSK/WPA3-SAE
  { key: 'rssi', label: 'dBm', ch: 4, num: true }, // -100
  { key: 'n', label: 'Seen', ch: 6, num: true },
  { key: 'last', label: 'Last', ch: 9, num: true },// HH:MM:SSZ
  { key: 'pos', label: 'Position', ch: 22 },       // -33.12345, -151.12345
];

/** Column width in ch: its widest value or its label plus the sort arrow. */
export const colCh = (c: { label: string; ch: number }): number => Math.max(c.ch, c.label.length + 2);

/** Total table width: every column plus its two space-3 paddings. */
export const TABLE_WIDTH = `calc(${COLUMNS.reduce((n, c) => n + colCh(c), 0)}ch + ${COLUMNS.length * 2} * var(--space-3))`;

function value(ap: ApRow, k: SortKey): string | number {
  switch (k) {
    case 'auth': return authName(ap.auth);
    case 'ssid': return ap.hidden ? '' : ap.ssid;
    // North to south, APs without a position last (ascending) or first.
    case 'pos': return apPos(ap)?.[0] ?? -999;
    default: return ap[k];
  }
}

/** Filter (case-insensitive over SSID, BSSID, security) then sort. */
export function filterSort(rows: ApRow[], filter: string, key: SortKey, desc: boolean): ApRow[] {
  const f = filter.trim().toLowerCase();
  const out = f
    ? rows.filter((ap) => `${ap.ssid} ${ap.bssid} ${authName(ap.auth)}`.toLowerCase().includes(f))
    : [...rows];
  const dir = desc ? -1 : 1;
  return out.sort((a, b) => {
    const va = value(a, key);
    const vb = value(b, key);
    return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * dir;
  });
}
