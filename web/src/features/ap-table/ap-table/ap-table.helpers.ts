import { type MouseEvent } from 'react';
import { authName, latLonStr } from '@/core/format';
import { apPos, type ApRow } from '@/core/survey/aggregate';
import { type SortKey } from './ap-table.types';

/** The second press of a double click would select the cell's word. */
export const noTextSelect = (e: MouseEvent): void => {
  if (e.detail > 1) e.preventDefault();
};

/** AP position as "lat, lon" at 5 decimals (about 1.1 m), or null when no
 *  sighting of it had a GPS fix. Centroid first, else the best sighting. */
export function posStr(ap: ApRow): string | null {
  const p = apPos(ap);
  return p ? latLonStr(p[0], p[1]) : null;
}

/** Column width in ch: its widest value or its label plus the sort arrow. */
export const colCh = (c: { label: string; ch: number }): number => Math.max(c.ch, c.label.length + 2);

/** "#3, #7" */
export const sessionsStr = (ap: ApRow): string => (ap.sessions ?? []).map((id) => `#${id}`).join(', ');

export function value(ap: ApRow, k: SortKey): string | number {
  switch (k) {
    case 'auth': return authName(ap.auth);
    case 'ssid': return ap.hidden ? '' : ap.ssid;
    // North to south, APs without a position last (ascending) or first.
    case 'pos': return apPos(ap)?.[0] ?? -999;
    // By the first session that saw it.
    case 'sessions': return ap.sessions?.[0] ?? 0;
    default: return ap[k];
  }
}

/** Filter (case-insensitive over SSID, BSSID, security; "#3" also finds the
 *  APs seen in session 3) then sort. */
export function filterSort(rows: ApRow[], filter: string, key: SortKey, desc: boolean): ApRow[] {
  const f = filter.trim().toLowerCase();
  const out = f
    ? rows.filter((ap) => `${ap.ssid} ${ap.bssid} ${authName(ap.auth)}`.toLowerCase().includes(f)
      || ap.sessions?.some((id) => `#${id}` === f))
    : [...rows];
  const dir = desc ? -1 : 1;
  return out.sort((a, b) => {
    const va = value(a, key);
    const vb = value(b, key);
    return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * dir;
  });
}
