// Seconds the open session has been recording, ticking between statuses.
//
// Over USB the status carries rec.elapsed_s (device uptime since the session
// opened): each new value re-anchors the clock, and the browser counts on
// from it until the next status. Over BLE there is no such field: the clock
// starts at 0 when this app first sees the session, and keeps going while
// the session number stays the same.

import { useEffect, useState } from 'react';

import type { Status } from '@/core/api';

interface Anchor { session: number; devS: number | undefined; base: number; at: number; now: number }

const TICK_MS = 250;

export function useRecClock(rec: Status['rec']): number {
  const recording = rec.state === 'recording';
  const { session, elapsed_s: devS } = rec;
  const [a, setA] = useState<Anchor | null>(null);

  useEffect(() => {
    if (!recording) return undefined;
    const tick = (): void => setA((c) => {
      const now = Date.now();
      const same = c !== null && c.session === session;
      if (same && c.devS === devS) return { ...c, now };
      // New session, or a fresh device value: anchor here. Without a device
      // value (BLE) carry the running count over for the same session.
      const base = devS ?? (same ? c.base + (now - c.at) / 1000 : 0);
      return { session, devS, base, at: now, now };
    });
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [recording, session, devS]);

  if (!recording) return 0;
  if (!a || a.session !== session) return devS ?? 0;
  return a.base + (a.now - a.at) / 1000;
}
