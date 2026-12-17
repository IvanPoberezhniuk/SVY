// The colour theme in use (Settings > Appearance, map settings panel). Kept
// in localStorage; bad or blocked storage -> amber, and a change still
// applies for this page load. CSS follows through applyTheme (main.tsx
// subscribes); canvas/MapLibre code reads currentTheme() when it draws.

import { useSyncExternalStore } from 'react';

import { ACCENT_IDS, DEFAULT_ACCENT, themeFor, type AccentId } from './accents';
import type { Theme } from './theme';

const KEY = 'svy.accent';

/** Stored text (or null) -> a known theme id; anything else is the default. */
export function parseAccent(text: string | null): AccentId {
  return text !== null && (ACCENT_IDS as string[]).includes(text) ? (text as AccentId) : DEFAULT_ACCENT;
}

function load(): AccentId {
  try {
    return parseAccent(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_ACCENT;
  }
}

let current: AccentId | null = null;
let currentT: Theme | null = null;
const listeners = new Set<() => void>();

export function getAccent(): AccentId {
  current ??= load();
  return current;
}

export function currentTheme(): Theme {
  currentT ??= themeFor(getAccent());
  return currentT;
}

export function setAccent(id: AccentId): void {
  if (id === getAccent()) return;
  current = id;
  currentT = null;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // blocked storage: the change still applies for this page load
  }
  for (const l of listeners) l();
}

export function subscribeAccent(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAccent(): AccentId {
  return useSyncExternalStore(subscribeAccent, getAccent);
}

/** Signal bands, strongest first: at or above `min` dBm gets `color`.
 *  Weaker than the last band is `err`. The MapLibre group colour reads the
 *  same table. Colours of the theme in use (`t` for tests). */
export function rssiBands(t: Theme = currentTheme()): readonly { min: number; color: string }[] {
  const c = t.colors;
  return [
    { min: -60, color: c.ok },
    { min: -72, color: c.warn },
    { min: -82, color: c.caution },
  ];
}

/** Signal strength -> marker colour (map legend), in the theme in use. One
 *  argument only, so `.map(rssiColor)` stays safe. */
export function rssiColor(rssi: number): string {
  const t = currentTheme();
  return rssiBands(t).find((b) => rssi >= b.min)?.color ?? t.colors.err;
}
