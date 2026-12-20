// Map display settings (MapSettings FAB panel): 2D/3D view, dark/light map
// style, plain/satellite base, street names on/off, label language. One
// zustand store persisted to localStorage, so the Live and session-viewer
// maps (and other tabs) follow the same prefs whichever panel changed them.
// Bad or blocked storage -> defaults; a change still applies for this page.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';

import * as z from 'zod/mini';

import { oneOf, parseJsonOr } from '@/shared/lib/json';
import { followOtherTabs, safeStorage } from '@/shared/lib/safe-storage';

const VIEWS = ['2d', '3d'] as const;
const THEMES = ['dark', 'light'] as const;
const BASES = ['plain', 'satellite'] as const;
const STREETS = ['show', 'hide'] as const;

export type MapView = (typeof VIEWS)[number];
export type MapTheme = (typeof THEMES)[number];
export type MapBase = (typeof BASES)[number];
/** Street-name labels; place names (cities, villages) and road numbers always show. */
export type MapStreets = (typeof STREETS)[number];
/** `auto` follows the browser language; `local` is each place's own name. */
export type LangPref = 'auto' | 'local' | 'en' | 'uk' | 'de' | 'fr' | 'es' | 'pl';

export interface MapPrefs {
  view: MapView;
  theme: MapTheme;
  base: MapBase;
  streets: MapStreets;
  lang: LangPref;
}

export const LANG_OPTIONS: readonly { value: LangPref; label: string }[] = [
  { value: 'auto', label: 'Browser language' },
  { value: 'local', label: 'Local names' },
  { value: 'en', label: 'English' },
  { value: 'uk', label: 'Українська' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
  { value: 'pl', label: 'Polski' },
];

export const DEFAULT_PREFS: MapPrefs = { view: '2d', theme: 'dark', base: 'plain', streets: 'show', lang: 'auto' };

const KEY = 'svy.mapPrefs';

const PrefsSchema = z.object({
  view: oneOf(VIEWS, DEFAULT_PREFS.view),
  theme: oneOf(THEMES, DEFAULT_PREFS.theme),
  base: oneOf(BASES, DEFAULT_PREFS.base),
  streets: oneOf(STREETS, DEFAULT_PREFS.streets),
  lang: oneOf(LANG_OPTIONS.map((l) => l.value), DEFAULT_PREFS.lang),
});

/** Any JSON text (or null) -> valid prefs; unknown or missing fields take the default. */
export function parsePrefs(text: string | null): MapPrefs {
  return parseJsonOr(PrefsSchema, text, DEFAULT_PREFS);
}

/** Label language code for the `name:<code>` tile fields, or null for local
 *  names. `auto` takes the primary subtag of the first browser language
 *  (`uk-UA` -> `uk`); without one it is English. */
export function resolveLang(pref: LangPref, navLangs: readonly string[]): string | null {
  if (pref === 'local') return null;
  if (pref !== 'auto') return pref;
  const sub = navLangs[0]?.split('-')[0]?.toLowerCase();
  return sub && /^[a-z]{2,3}$/.test(sub) ? sub : 'en';
}

interface MapPrefsStore extends MapPrefs {
  set: (patch: Partial<MapPrefs>) => void;
}

const useStore = create<MapPrefsStore>()(
  persist(
    (set) => ({ ...DEFAULT_PREFS, set: (patch) => set(patch) }),
    {
      name: KEY,
      // Same plain-JSON value as before the store moved to zustand, validated on read.
      storage: safeStorage(parsePrefs, (p) => JSON.stringify(p)),
      partialize: ({ view, theme, base, streets, lang }) => ({ view, theme, base, streets, lang }),
    },
  ),
);

// Another tab changed the prefs: take them here too.
followOtherTabs(KEY, () => useStore.persist.rehydrate());

export function setMapPrefs(patch: Partial<MapPrefs>): void {
  useStore.getState().set(patch);
}

export function useMapPrefs(): MapPrefs {
  return useStore(useShallow(({ view, theme, base, streets, lang }) => ({ view, theme, base, streets, lang })));
}
