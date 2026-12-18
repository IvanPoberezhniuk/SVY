// Where the floating HUD and tab bar islands are (md and up), so a view can
// keep a panel clear of them only where it would actually run under one.
// Below md the bars are in the flow and both are null.

import { createContext, useContext } from 'react';

/** An island's horizontal extent (viewport px) and the height it covers,
 *  its margins included. */
export interface Island { left: number; right: number; height: number }

export interface Chrome { top: Island | null; bottom: Island | null }

export const ChromeContext = createContext<Chrome>({ top: null, bottom: null });

export const useChrome = (): Chrome => useContext(ChromeContext);

/** The bottom tab bar (position: relative). A view portals a bar marked
 *  `data-covers-tabs` into it to lay it exactly over the tabs, which are
 *  then hidden (the sessions selection actions), so there is never a second
 *  island. Null until the bar is mounted. */
export const TabBarContext = createContext<HTMLElement | null>(null);

export const useTabBar = (): HTMLElement | null => useContext(TabBarContext);

/** True if the horizontal span [left, right] (plus `gap`) meets the island. */
export const overlaps = (i: Island | null, left: number, right: number, gap: number): boolean =>
  i !== null && right + gap > i.left && left - gap < i.right;
