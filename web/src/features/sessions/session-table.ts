// Sessions table: search, sort, selection state and the saved view.
// Pure, so test/sessionTable.test.ts covers it.

import type { SessionInfo } from '@/core/api';
import { utcStr } from '@/core/format';

import { sessionFileName } from './session-model';

export type SortKey = 'id' | 'created' | 'bytes' | 'key' | 'status';

export interface TableView { query: string; key: SortKey; desc: boolean }

export const DEFAULT_VIEW: TableView = { query: '', key: 'id', desc: true };

const SORT_KEYS: readonly SortKey[] = ['id', 'created', 'bytes', 'key', 'status'];

/** Status word shown and searched: the open session is still being written. */
export const statusWord = (si: SessionInfo): string => (si.open ? 'recording' : 'sealed');

/** Text the search box matches against (case-insensitive). */
export function searchText(si: SessionInfo): string {
  const created = si.created ? utcStr(si.created) : '';
  return `#${si.id} ${sessionFileName(si.id)} ${created} ${si.kid ?? ''} ${statusWord(si)}`.toLowerCase();
}

/** Sessions without a GPS time (created 0 or missing) sort last either way. */
function compare(a: SessionInfo, b: SessionInfo, key: SortKey): number {
  switch (key) {
    case 'created': return (a.created ?? 0) - (b.created ?? 0);
    case 'bytes': return a.bytes - b.bytes;
    case 'key': return (a.kid ?? '').localeCompare(b.kid ?? '');
    case 'status': return Number(a.open) - Number(b.open);
    default: return a.id - b.id;
  }
}

export function filterSort(list: SessionInfo[], query: string, key: SortKey, desc: boolean): SessionInfo[] {
  const q = query.trim().toLowerCase();
  const out = q ? list.filter((si) => searchText(si).includes(q)) : [...list];
  const dir = desc ? -1 : 1;
  return out.sort((a, b) => {
    if (key === 'created' && !a.created !== !b.created) return a.created ? -1 : 1;
    // Ties fall back to the newest id first, so the order never jumps.
    return compare(a, b, key) * dir || b.id - a.id;
  });
}

/** The header checkbox: how many of the shown rows are selected. */
export function selectionState(selected: ReadonlySet<number>, shown: readonly SessionInfo[]): 'none' | 'some' | 'all' {
  const n = shown.filter((si) => selected.has(si.id)).length;
  return n === 0 ? 'none' : n === shown.length ? 'all' : 'some';
}

/** Numbers sort high-to-low first; text low-to-high. */
export const firstDesc = (key: SortKey): boolean => key !== 'key';

const VIEW_KEY = 'svy.sessions.view';

export function parseView(text: string | null): TableView {
  try {
    const v: unknown = text ? JSON.parse(text) : null;
    if (!v || typeof v !== 'object') return DEFAULT_VIEW;
    const o = v as Partial<Record<keyof TableView, unknown>>;
    return {
      query: typeof o.query === 'string' ? o.query.slice(0, 100) : DEFAULT_VIEW.query,
      key: SORT_KEYS.includes(o.key as SortKey) ? (o.key as SortKey) : DEFAULT_VIEW.key,
      desc: typeof o.desc === 'boolean' ? o.desc : DEFAULT_VIEW.desc,
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

/** Search and sort survive tab switches and reloads (this browser tab only). */
export function loadView(): TableView {
  try {
    return parseView(sessionStorage.getItem(VIEW_KEY));
  } catch {
    return DEFAULT_VIEW;
  }
}

export function saveView(v: TableView): void {
  try {
    sessionStorage.setItem(VIEW_KEY, JSON.stringify(v));
  } catch {
    // blocked storage: the view still applies until the page reloads
  }
}
