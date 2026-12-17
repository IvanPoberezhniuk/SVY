import { cx } from '../lib/cx';
import s from './ProgressBar.module.css';

/** 0..100 % fill; turns `caution` from `warnAt` up. */
export function ProgressBar({ pct, warnAt = 90 }: { pct: number; warnAt?: number }) {
  return (
    <span className={s.bar}>
      <span className={cx(s.fill, pct >= warnAt && s.caution)} style={{ width: `${pct.toFixed(0)}%` }} />
    </span>
  );
}
