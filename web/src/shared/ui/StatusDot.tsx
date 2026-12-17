import { cx } from '../lib/cx';
import s from './StatusDot.module.css';

/** Small round indicator; `live` pulses green (scan running). */
export function StatusDot({ live }: { live: boolean }) {
  return <span className={cx(s.dot, live && s.live)} />;
}
