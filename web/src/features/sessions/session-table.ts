// Sessions table: search, sort, selection state and the saved view.
// Pure, so test/session-table.test.ts covers it.

import * as z from 'zod/mini';

import type { SessionInfo } from '@/core/api';
import { utcStr } from '@/core/format';
import { oneOf, parseJsonOr } from '@/shared/lib/json';

import { sessionFileName } from './session-model';

export type SortKey = 'id' | 'created' | 'bytes' | 'key' | 'status';

/** Search and sort of the table (saved by hooks/use-table-view.ts). */
/** Search and sort of the table (saved by hooks/use-table-view.ts). */
export interface TableView { query: string; key: SortKey; desc: boolean }

export const DEFAULT_VIEW: TableView = { query: '', key: 'id', desc: true };

const SORT_KEYS: readonly SortKey[] = ['id', 'created', 'bytes', 'key', 'status'];

const ViewSchema = z.object({
  query: z.catch(z.pipe(z.string(), z.transform((q) => q.slice(0, 100))), DEFAULT_VIEW.query),
  key: oneOf(SORT_KEYS, DEFAULT_VIEW.key),
  desc: z.catch(z.boolean(), DEFAULT_VIEW.desc),
});

/** Status word shown and searched: the open session is still being written. */
export const statusWord = (si: SessionInfo): string => (si.open ? 'recording' : 'sealed');

/** Text the search box matches against (case-insensitive). */
export function searchText(si: SessionInfo): string {
  // Both the ISO form and the table's dotted date (YYYY.MM.DD) match.
  const created = si.created ? `${utcStr(si.created)} ${utcStr(si.created).slice(0, 10).replaceAll('-', '.')}` : '';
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


/** Saved text (or null) -> a valid view; anything unknown takes the default. */
export function parseView(text: string | null): TableView {
  return parseJsonOr(ViewSchema, text, DEFAULT_VIEW);
}
