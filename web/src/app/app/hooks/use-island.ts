import { useEffect, useState, type RefObject } from 'react';

import { type Island } from '@/shared/hooks/use-chrome';

import { sameIsland } from '../app.helpers';

/** The island inside wrapper `el` while it floats (position absolute, md and
 *  up), else null. Height is the wrapper's: the island plus its margins (el
 *  is a flex column, so they count). */
export function useIsland(el: RefObject<HTMLElement | null>): Island | null {
  const [island, setIsland] = useState<Island | null>(null);
  useEffect(() => {
    const w = el.current;
    const bar = w?.firstElementChild;
    if (!w || !bar) return undefined;
    const measure = (): void => {
      const r = bar.getBoundingClientRect();
      const next = getComputedStyle(w).position === 'absolute'
        ? { left: Math.round(r.left), right: Math.round(r.right), height: w.offsetHeight }
        : null;
      setIsland((cur) => (sameIsland(cur, next) ? cur : next));
    };
    // The wrapper spans the window, so it also reports window resizes.
    const ro = new ResizeObserver(measure);
    ro.observe(w);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [el]);
  return island;
}
