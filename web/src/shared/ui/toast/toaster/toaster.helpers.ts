import { overlaps, type Chrome } from '@/shared/hooks/use-chrome';

import { EDGE_GAP, FAB_COLUMN, TOAST_WIDTH } from './toaster.constants';

/** The stack's distance from the window edges (px). `bottom` and `right` are
 *  for md and up: in the corner, above the tab bar only if it would run under
 *  it. `top` is for the narrow layout: under the HUD. */
export function toastInsets(chrome: Chrome, winWidth: number, besideFabs: boolean): { top: number; right: number; bottom: number } {
  const right = besideFabs ? FAB_COLUMN : 0;
  const edge = winWidth - right - EDGE_GAP;
  const overBar = overlaps(chrome.bottom, edge - TOAST_WIDTH, edge, EDGE_GAP);
  return { top: chrome.top?.height ?? 0, right, bottom: overBar ? chrome.bottom?.height ?? 0 : 0 };
}
