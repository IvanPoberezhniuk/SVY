// Data table parts, after MUI's Table family, with the look of the AP list:
//
//   <TableContainer>                       scroll box, sticky header
//     <Table>
//       <TableHead><TableRow>
//         <TableCell align="left">Sat</TableCell>
//         <TableCell sortDirection="desc" onSort={...}>C/N0</TableCell>
//       </TableRow></TableHead>
//       <TableBody>
//         <TableRow selected onClick={...}><TableCell>…</TableCell></TableRow>
//         <TableEmptyRow colSpan={8}>nothing yet</TableEmptyRow>
//       </TableBody>
//     </Table>
//   </TableContainer>
//
// Cells are right-aligned (numbers) unless align="left". A TableCell inside
// TableHead renders a <th>. The header row is sticky; its background is
// --table-head-bg (default: the card colour), so a table on another surface
// sets that variable.

import { createContext, useContext, type HTMLAttributes, type ReactNode, type Ref, type TdHTMLAttributes } from 'react';

import { cx } from '../lib/cx';
import s from './Table.module.css';

const HeadCtx = createContext(false);

export function TableContainer({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.container, className)} {...rest} />;
}

interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Column widths come from a <colgroup> and the table width, never from the rows. */
  fixed?: boolean;
}

export function Table({ fixed, className, ...rest }: TableProps) {
  return <table className={cx(s.table, fixed && s.fixed, className)} {...rest} />;
}

export function TableHead({ children, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead {...rest}><HeadCtx.Provider value>{children}</HeadCtx.Provider></thead>;
}

export function TableBody({ ref, ...rest }: HTMLAttributes<HTMLTableSectionElement> & { ref?: Ref<HTMLTableSectionElement> }) {
  return <tbody ref={ref} {...rest} />;
}

interface RowProps extends HTMLAttributes<HTMLTableRowElement> {
  selected?: boolean;
  /** Dim the whole row (e.g. a satellite with no signal). */
  faint?: boolean;
}

export function TableRow({ selected, faint, className, ...rest }: RowProps) {
  return <tr className={cx(rest.onClick && s.clickable, selected && s.selected, faint && s.faint, className)} {...rest} />;
}

interface CellProps extends Omit<TdHTMLAttributes<HTMLTableCellElement>, 'align'> {
  align?: 'left' | 'right';
  muted?: boolean;
  /** Head cells: the column is sorted this way (shows the lit arrow). */
  sortDirection?: 'asc' | 'desc' | false;
  /** Head cells: makes the column sortable (clickable, with the sort icon). */
  onSort?: () => void;
}

export function TableCell({ align = 'right', muted, sortDirection, onSort, className, children, ...rest }: CellProps) {
  const head = useContext(HeadCtx);
  const cls = cx(align === 'left' && s.left, muted && s.muted, className);
  if (!head) return <td className={cls} {...rest}>{children}</td>;
  return (
    <th
      className={cx(cls, onSort && s.sortable, sortDirection && s.sorted)}
      aria-sort={sortDirection ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
      onClick={onSort}
      {...rest}
    >
      {children}
      {onSort && <SortIcon dir={sortDirection || undefined} />}
    </th>
  );
}

/** One full-width muted row for "no data" / "no match". */
export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return <tr className={s.empty}><td colSpan={colSpan}>{children}</td></tr>;
}

/** Up/down pair shown on every sortable header, so the label never shifts when
 *  the sort moves. Both arrows are dim; the sorted column lights the one that
 *  shows its direction. */
function SortIcon({ dir }: { dir?: 'asc' | 'desc' }) {
  return (
    // Size and fill as attributes too, so it stays small even before the CSS loads.
    <svg className={s.sortIcon} width="7" height="11" viewBox="0 0 8 12" fill="currentColor" aria-hidden="true">
      <path className={cx(dir === 'asc' && s.on)} d="M4 1 7 5H1Z" />
      <path className={cx(dir === 'desc' && s.on)} d="M1 7h6L4 11Z" />
    </svg>
  );
}
