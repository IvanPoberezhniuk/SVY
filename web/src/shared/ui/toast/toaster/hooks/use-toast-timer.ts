import { useEffect, useRef } from 'react';

/** Calls onDone after `ms`. Pausing keeps the time left; a new `seq` starts over. */
export function useToastTimer({ ms, seq, paused, onDone }: { ms: number; seq: number; paused: boolean; onDone: () => void }): void {
  const left = useRef(ms);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => { left.current = ms; }, [ms, seq]);

  useEffect(() => {
    if (paused) return undefined;
    const start = performance.now();
    const t = window.setTimeout(() => done.current(), left.current);
    return () => {
      window.clearTimeout(t);
      left.current -= performance.now() - start;
    };
  }, [ms, seq, paused]);
}
