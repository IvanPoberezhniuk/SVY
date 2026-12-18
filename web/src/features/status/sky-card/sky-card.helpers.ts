import { type Sat, type Sky } from '@/core/gnss';

import { type SatKey } from './sky-card.types';

export const dop = (v: number | null): string => (v === null || v >= 99 ? '—' : v.toFixed(2));

export const countTracked = (sky: Sky) => sky.sats.filter((x) => x.cno > 0).length;
export const countUsed = (sky: Sky) => sky.sats.filter((x) => x.used).length;

/** Compare for an ascending sort; a missing elevation/azimuth always sorts last. */
export function satCompare(key: SatKey, a: Sat, b: Sat): number {
  switch (key) {
    case 'sat': return a.letter.localeCompare(b.letter) || a.prn - b.prn;
    case 'system': return a.system.localeCompare(b.system);
    case 'signal': return a.signal.localeCompare(b.signal);
    case 'cno': return a.cno - b.cno;
    case 'used': return Number(a.used) - Number(b.used);
    case 'elevation':
    case 'azimuth': return (a[key] ?? -1) - (b[key] ?? -1);
  }
}

export const skyHintTone = (tracked: number, used: number) => (used >= 4 ? 'ok' : tracked > 0 ? 'warn' : 'err') as 'ok' | 'warn' | 'err';
