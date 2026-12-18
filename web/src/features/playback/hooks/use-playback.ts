// React side of PlaybackClock: one clock per timeline, and two ways to read
// it (every frame for the bar, throttled for the map and table).

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { PlaybackClock, type ClockState } from '../clock';

/** A clock for the timeline, stopped when the component unmounts or the timeline changes. */
export function usePlaybackClock(tl: { duration: number }): PlaybackClock {
  const clock = useMemo(() => new PlaybackClock(tl.duration), [tl]);
  useEffect(() => () => clock.destroy(), [clock]);
  return clock;
}

/** The clock state on every change (the bar). */
export function useClockState(clock: PlaybackClock): ClockState {
  return useSyncExternalStore(clock.subscribe, clock.get);
}

/** The clock state at most once per `ms` (the latest always lands): the
 *  map and table do not need 60 updates a second. */
export function useThrottledClockState(clock: PlaybackClock, ms: number): ClockState {
  const [state, setState] = useState(clock.get);
  const [seen, setSeen] = useState(clock);
  if (seen !== clock) {
    setSeen(clock);
    setState(clock.get());
  }
  useEffect(() => {
    let last = 0;
    let timer = 0;
    const push = (): void => {
      timer = 0;
      last = performance.now();
      setState(clock.get());
    };
    const unsub = clock.subscribe(() => {
      if (timer) return;
      const wait = ms - (performance.now() - last);
      if (wait <= 0) push();
      else timer = window.setTimeout(push, wait);
    });
    return () => {
      unsub();
      clearTimeout(timer);
    };
  }, [clock, ms]);
  return state;
}
