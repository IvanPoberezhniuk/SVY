import type { Sat } from '@/core/gnss';

/** A satellite on the plot; `gone` = no longer reported, faded out where it last was. */
export interface PlotSat {
  sat: Sat;
  gone: boolean;
}
