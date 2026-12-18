// Sessions table logic (src/features/sessions/session-table.ts).

import { describe, expect, it } from 'vitest';

import type { SessionInfo } from '@/core/api';
import { DEFAULT_VIEW, filterSort, parseView, selectionState } from '@/features/sessions/session-table';

const T = Date.UTC(2026, 11, 18, 14, 30, 0) / 1000;
const LIST: SessionInfo[] = [
  { id: 3, bytes: 500, open: true, created: T + 3600, kid: 'aaaa000011112222' },
  { id: 7, bytes: 100, open: false, created: 0, kid: 'bbbb000011112222' },
  { id: 12, bytes: 900, open: false, created: T, kid: null },
  { id: 5, bytes: 100, open: false }, // older firmware: no header fields
];
const ids = (xs: SessionInfo[]): number[] => xs.map((x) => x.id);

describe('filterSort', () => {
  it('searches id, file name, date, key and status', () => {
    expect(ids(filterSort(LIST, '#7', 'id', true))).toEqual([7]);
    expect(ids(filterSort(LIST, '000012', 'id', true))).toEqual([12]);
    expect(ids(filterSort(LIST, '2026-12-18 15:', 'id', true))).toEqual([3]);
    expect(ids(filterSort(LIST, 'BBBB', 'id', true))).toEqual([7]);
    expect(ids(filterSort(LIST, 'recording', 'id', true))).toEqual([3]);
    expect(ids(filterSort(LIST, '  ', 'id', true))).toEqual([12, 7, 5, 3]);
  });

  it('sorts sessions without a time last in both directions', () => {
    expect(ids(filterSort(LIST, '', 'created', true))).toEqual([3, 12, 7, 5]);
    expect(ids(filterSort(LIST, '', 'created', false))).toEqual([12, 3, 7, 5]);
  });

  it('breaks ties by the newest id', () => {
    expect(ids(filterSort(LIST, '', 'bytes', false))).toEqual([7, 5, 3, 12]);
    expect(ids(filterSort(LIST, '', 'status', true))).toEqual([3, 12, 7, 5]);
  });

  it('does not change the input', () => {
    const copy = [...LIST];
    filterSort(LIST, '', 'bytes', true);
    expect(LIST).toEqual(copy);
  });
});

describe('selectionState', () => {
  const shown = filterSort(LIST, 'sealed', 'id', true); // 12, 7, 5
  it('counts only the shown rows', () => {
    expect(selectionState(new Set(), shown)).toBe('none');
    expect(selectionState(new Set([3]), shown)).toBe('none');
    expect(selectionState(new Set([3, 7]), shown)).toBe('some');
    expect(selectionState(new Set([12, 7, 5]), shown)).toBe('all');
  });
});

describe('parseView', () => {
  it('falls back field by field', () => {
    expect(parseView(null)).toEqual(DEFAULT_VIEW);
    expect(parseView('not json')).toEqual(DEFAULT_VIEW);
    expect(parseView('{"query":"x","key":"bytes","desc":false}')).toEqual({ query: 'x', key: 'bytes', desc: false });
    expect(parseView('{"query":1,"key":"nope","desc":"yes"}')).toEqual(DEFAULT_VIEW);
  });
});
