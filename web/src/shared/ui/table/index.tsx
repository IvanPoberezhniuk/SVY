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

import { useContext, type HTMLAttributes, type ReactNode, type Ref } from 'react';

import { cx } from '@/shared/lib/cx';
import s from './table.module.css';

import { type CellProps, type RowProps, type TableProps } from './table.types';
import { HeadCtx } from './table.constants';
import { SortIcon } from './components/sort-icon';

export function TableContainer({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.container, className)} {...rest} />;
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

export function TableRow({ selected, faint, className, ...rest }: RowProps) {
  return <tr className={cx(rest.onClick && s.clickable, selected && s.selected, faint && s.faint, className)} {...rest} />;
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
