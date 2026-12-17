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

/** True if the horizontal span [left, right] (plus `gap`) meets the island. */
export const overlaps = (i: Island | null, left: number, right: number, gap: number): boolean =>
  i !== null && right + gap > i.left && left - gap < i.right;
