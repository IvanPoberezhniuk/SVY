// Press feedback for buttons whose action leaves the page looking the same
// (refresh, copy, skip, mark): the button's icon moves, so the press reads.
//   const spin = useIconMotion('spin');
//   <Button onClick={() => void spin.hold(refresh())}>
//     <Icon key={spin.key} name="refresh" className={spin.className} />
//   </Button>
// `play()` runs the motion once; `hold(work)` (spin) turns until the work
// settles, at least one turn, and stops on a full turn. `key` remounts the
// icon so a quick second press restarts the motion.

import { useCallback, useEffect, useRef, useState } from 'react';

import { theme } from '@/theme';

import { cx } from '../lib/cx';
import s from './icon-motion.module.css';

export type IconMotion = 'spin' | 'pop' | 'wave' | 'nudgeLeft' | 'nudgeRight' | 'shake';

export function useIconMotion(motion: IconMotion) {
  const [run, setRun] = useState({ n: 0, loop: false });
  const pending = useRef(0);
  // True from a hold's start until its last turn ends.
  const looping = useRef(false);
  const started = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const play = useCallback((): void => {
    if (!looping.current) setRun((r) => ({ n: r.n + 1, loop: false }));
  }, []);

  const hold = useCallback(async <T,>(work: Promise<T>): Promise<T> => {
    pending.current += 1;
    window.clearTimeout(timer.current);
    if (!looping.current) {
      looping.current = true;
      started.current = performance.now();
      setRun((r) => ({ n: r.n + 1, loop: true }));
    }
    try {
      return await work;
    } finally {
      pending.current -= 1;
      if (pending.current === 0) {
        const turn = theme.motion.spinMs;
        const left = turn - ((performance.now() - started.current) % turn);
        timer.current = window.setTimeout(() => {
          looping.current = false;
          setRun((r) => ({ ...r, loop: false }));
        }, left);
      }
    }
  }, []);

  return {
    play,
    hold,
    key: run.n,
    className: run.n === 0 ? undefined : cx(s[motion], run.loop && s.loop),
  };
}

/** A check mark for a moment after an action worked (Copy, Save):
 *  `{done ? <Icon name="check" className={doneClass} /> : <Icon name="copy" />}`. */
export function useDoneMark(ms: number = theme.motion.doneMs) {
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const mark = useCallback((): void => {
    window.clearTimeout(timer.current);
    setDone(true);
    timer.current = window.setTimeout(() => setDone(false), ms);
  }, [ms]);
  return { done, mark };
}

/** The check mark pops in, in the success colour. */
export const doneClass = cx(s.pop, s.done);
