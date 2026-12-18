import { type HTMLAttributes, type TdHTMLAttributes } from 'react';

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Column widths come from a <colgroup> and the table width, never from the rows. */
  fixed?: boolean;
}

export interface RowProps extends HTMLAttributes<HTMLTableRowElement> {
  selected?: boolean;
  /** Dim the whole row (e.g. a satellite with no signal). */
  faint?: boolean;
}

export interface CellProps extends Omit<TdHTMLAttributes<HTMLTableCellElement>, 'align'> {
  align?: 'left' | 'right';
  muted?: boolean;
  /** Head cells: the column is sorted this way (shows the lit arrow). */
  sortDirection?: 'asc' | 'desc' | false;
  /** Head cells: makes the column sortable (clickable, with the sort icon). */
  onSort?: () => void;
}
