import { cx } from '../lib/cx';
import { toneClass, type Tone } from './tone';
import s from './ProgressRing.module.css';

// r = 100 / 2π, so the circumference is 100 and the dash length is the percent.
const R = 15.9155;

/** 0..100 % as a ring with the number inside. The arc takes the tone's
 *  colour (dim when no tone); the track stays faint. */
export function ProgressRing({ pct, tone, label, className }: { pct: number; tone?: Tone | null; label?: string; className?: string }) {
  const p = Math.min(100, Math.max(0, pct));
  return (
    <span className={cx(s.ring, toneClass(tone), className)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)} aria-label={label}>
      <svg viewBox="0 0 36 36" aria-hidden>
        <circle className={s.track} cx="18" cy="18" r={R} />
        {p > 0 && <circle className={s.arc} cx="18" cy="18" r={R} strokeDasharray={`${p} 100`} />}
      </svg>
      <span className={s.num}>{Math.round(p)}<span className={s.unit}>%</span></span>
    </span>
  );
}
