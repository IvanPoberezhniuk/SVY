// Click-to-sort state shared by the data tables: a click on the sorted
// column flips the direction; a click on another column sorts it, numbers
// high-to-low first (`firstDesc`), text low-to-high.

import { type CellProps } from './table.types';

export interface Sort<K extends string> {
  key: K;
  desc: boolean;
}

/** The state after a click on column `key`; other fields of `s` are kept. */
export function nextSort<K extends string, S extends Sort<K>>(s: S, key: K, firstDesc: boolean): S {
  return s.key === key ? { ...s, desc: !s.desc } : { ...s, key, desc: firstDesc };
}

/** Props for the head <TableCell> of column `key`. */
export function sortCellProps<K extends string, S extends Sort<K>>(
  s: S,
  key: K,
  setSort: (update: (prev: S) => S) => void,
  firstDesc = false,
): Pick<CellProps, 'sortDirection' | 'onSort'> {
  return {
    sortDirection: s.key === key && (s.desc ? 'desc' : 'asc'),
    onSort: () => setSort((prev) => nextSort(prev, key, firstDesc)),
  };
}
