import { cx } from '@/shared/lib/cx';
import s from './spinner.module.css';

/** A turning ring the size of an icon, for a button that is waiting: <><Spinner />loading</>. */
export function Spinner({ className }: { className?: string }) {
  return <span className={cx(s.spinner, className)} aria-hidden="true" />;
}
