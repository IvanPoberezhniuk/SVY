import type { Sat } from '@/core/gnss';

import { R } from './sky-plot.constants';
import { type PlotSat } from './sky-plot.types';

export function xy(el: number, az: number): [number, number] {
  const r = (R * (90 - Math.max(0, Math.min(90, el)))) / 90;
  const a = (az * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
}

/** The plot's satellites after a new sky: those with a known place, plus the
 *  ones seen before, marked gone. The order never changes, as moving an element
 *  would cut its transition short. */
export function mergeSky(prev: readonly PlotSat[], sats: readonly Sat[]): PlotSat[] {
  const now = new Map(sats.filter((x) => x.elevation !== null && x.azimuth !== null).map((x) => [x.id, x]));
  const kept = prev.map((p): PlotSat => {
    const sat = now.get(p.sat.id);
    now.delete(p.sat.id);
    return sat ? { sat, gone: false } : { sat: p.sat, gone: true };
  });
  return [...kept, ...[...now.values()].map((sat) => ({ sat, gone: false }))];
}
