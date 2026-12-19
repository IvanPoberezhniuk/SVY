import { useLayoutEffect, useRef } from 'react';

import { theme } from '@/theme';
import s from '@/features/status/sky.module.css';

/** C/N0 bar in the cell's colour; glides to a new length and colour. Not a CSS
 *  transition: the table re-sorts as signals change, and moving a row in the
 *  DOM cancels those. */
export function SignalBar({ pct }: { pct: number }) {
  const fill = useRef<HTMLSpanElement>(null);
  const shown = useRef<Keyframe | null>(null);

  useLayoutEffect(() => {
    const el = fill.current;
    if (!el) return;
    const from = shown.current;
    const to: Keyframe = { width: `${pct}%`, backgroundColor: getComputedStyle(el).backgroundColor };
    shown.current = to;
    if (from === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const anim = el.animate([from, to], { duration: theme.motion.dataMs, easing: theme.motion.ease });
    return () => anim.cancel();
  }, [pct]);

  return <span className={s.bar}><span ref={fill} className={s.fill} style={{ width: `${pct}%` }} /></span>;
}
