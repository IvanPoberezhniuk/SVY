import { useEffect, useState } from 'react';

/** Date.now(), refreshed every `periodMs` while `active` (for "3 s ago" labels). */
export function useNow(active: boolean, periodMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), periodMs);
    return () => clearInterval(id);
  }, [active, periodMs]);
  return now;
}

export const clock = (t: number): string => new Date(t).toLocaleTimeString([], { hour12: false });
