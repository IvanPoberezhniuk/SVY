// Popup grow animation (pop.module.css): usePresence keeps a popup mounted
// while it shrinks away, popOrigin points its grow at the trigger.
//   const { mounted, status } = usePresence(open, theme.motion.popOutMs);
//   {mounted && <div className={popClass} data-status={status} style={{ '--pop-origin': 'right bottom' }}>…}
// Floating UI popups take their status from useTransitionStatus instead.

import { useEffect, useState } from 'react';

import s from './pop.module.css';

export const popClass = s.pop;
/** Put on an element inside a .pop whose children should cascade as rows. */
export const popRowsClass = s.popRows;

/** Same names as Floating UI's useTransitionStatus. */
export type PopStatus = 'initial' | 'open' | 'close';

/** A popup's CSS transform-origin for a Floating UI placement: the edge
 *  facing its trigger (bottom-start → top left). */
export function popOrigin(placement: string): string {
  const [side, align] = placement.split('-') as [string, string | undefined];
  const across = side === 'top' || side === 'bottom';
  const edge = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[side] ?? 'center';
  const along = align === 'start' ? (across ? 'left' : 'top') : align === 'end' ? (across ? 'right' : 'bottom') : 'center';
  return across ? `${along} ${edge}` : `${edge} ${along}`;
}

/** Mount state for an animated popup without a Floating UI context: mounted
 *  one frame at 'initial' before 'open' (so the transition runs), kept
 *  mounted at 'close' for closeMs after `open` goes false. Reopening while
 *  it closes cancels the unmount. */
export function usePresence(open: boolean, closeMs: number): { mounted: boolean; status: PopStatus } {
  const [mounted, setMounted] = useState(open);
  const [status, setStatus] = useState<PopStatus>(open ? 'open' : 'close');

  // Adjust state while rendering (React docs: "storing information from previous renders").
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      if (!mounted) {
        setMounted(true);
        setStatus('initial');
      } else {
        setStatus('open');
      }
    } else {
      setStatus('close');
    }
  }

  useEffect(() => {
    if (status === 'initial') {
      const raf = requestAnimationFrame(() => setStatus('open'));
      return () => cancelAnimationFrame(raf);
    }
    if (status === 'close' && mounted) {
      const t = window.setTimeout(() => setMounted(false), closeMs);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [status, mounted, closeMs]);

  return { mounted, status };
}
