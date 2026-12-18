import { cx } from '@/shared/lib/cx';
import s from './status-dot.module.css';

/** Small round indicator; `live` pulses green (scan running). */
export function StatusDot({ live }: { live: boolean }) {
  return <span className={cx(s.dot, live && s.live)} />;
}
