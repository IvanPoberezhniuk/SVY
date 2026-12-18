import { cx } from '@/shared/lib/cx';

import s from '../../table.module.css';

/** Up/down pair shown on every sortable header, so the label never shifts when
 *  the sort moves. Both arrows are dim; the sorted column lights the one that
 *  shows its direction. */
export function SortIcon({ dir }: { dir?: 'asc' | 'desc' }) {
  return (
    // Size and fill as attributes too, so it stays small even before the CSS loads.
    <svg className={s.sortIcon} width="7" height="11" viewBox="0 0 8 12" fill="currentColor" aria-hidden="true">
      <path className={cx(dir === 'asc' && s.on)} d="M4 1 7 5H1Z" />
      <path className={cx(dir === 'desc' && s.on)} d="M1 7h6L4 11Z" />
    </svg>
  );
}
