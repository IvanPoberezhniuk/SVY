// The colour theme in use (Settings > Appearance, map settings panel). Kept
// in localStorage; bad or blocked storage -> amber, and a change still
// applies for this page load. CSS follows through applyTheme (main.tsx
// subscribes); canvas/MapLibre code reads currentTheme() when it draws.

import { useStore } from 'zustand';
import { persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';

import { followOtherTabs, safeStorage } from '@/shared/lib/safe-storage';

import { ACCENT_IDS, DEFAULT_ACCENT, themeFor, type AccentId } from './accents';
import type { Theme } from './theme';

const KEY = 'svy.accent';

/** Stored text (or null) -> a known theme id; anything else is the default. */
export function parseAccent(text: string | null): AccentId {
  return text !== null && (ACCENT_IDS as string[]).includes(text) ? (text as AccentId) : DEFAULT_ACCENT;
}

// Stored as the bare id ("amber"), as before the store moved to zustand.
const accentStore = createStore<{ accent: AccentId }>()(
  persist(() => ({ accent: DEFAULT_ACCENT }), {
    name: KEY,
    storage: safeStorage((text) => ({ accent: parseAccent(text) }), (s) => s.accent),
  }),
);

followOtherTabs(KEY, () => accentStore.persist.rehydrate());

export const getAccent = (): AccentId => accentStore.getState().accent;

let cached: { id: AccentId; theme: Theme } | null = null;

export function currentTheme(): Theme {
  const id = getAccent();
  if (cached?.id !== id) cached = { id, theme: themeFor(id) };
  return cached.theme;
}

export function setAccent(accent: AccentId): void {
  if (accent !== getAccent()) accentStore.setState({ accent });
}

/** Calls `fn` after the theme in use changed. */
export function subscribeAccent(fn: () => void): () => void {
  return accentStore.subscribe((s, prev) => {
    if (s.accent !== prev.accent) fn();
  });
}

export function useAccent(): AccentId {
  return useStore(accentStore, (s) => s.accent);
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
