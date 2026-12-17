// Map display settings (Live FAB panel): 2D/3D view, dark/light map style,
// plain/satellite base, street names on/off, label language. Kept in localStorage; both the Live
// and the session-viewer map follow them. Bad or blocked storage -> defaults.

import { useSyncExternalStore } from 'react';

export type MapView = '2d' | '3d';
export type MapTheme = 'dark' | 'light';
export type MapBase = 'plain' | 'satellite';
/** Street-name labels; place names (cities, villages) and road numbers always show. */
export type MapStreets = 'show' | 'hide';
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

const pick = <T extends string>(v: unknown, allowed: readonly T[], dflt: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : dflt;

/** Any JSON text (or null) -> valid prefs; unknown or missing fields take the default. */
export function parsePrefs(text: string | null): MapPrefs {
  let o: Record<string, unknown> = {};
  try {
    const v: unknown = text ? JSON.parse(text) : null;
    if (v && typeof v === 'object') o = v as Record<string, unknown>;
  } catch {
    // corrupt -> defaults
  }
  return {
    view: pick(o.view, ['2d', '3d'], DEFAULT_PREFS.view),
    theme: pick(o.theme, ['dark', 'light'], DEFAULT_PREFS.theme),
    base: pick(o.base, ['plain', 'satellite'], DEFAULT_PREFS.base),
    streets: pick(o.streets, ['show', 'hide'], DEFAULT_PREFS.streets),
    lang: pick(o.lang, LANG_OPTIONS.map((l) => l.value), DEFAULT_PREFS.lang),
  };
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

function load(): MapPrefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_PREFS;
  }
}

let current: MapPrefs | null = null;
const listeners = new Set<() => void>();

export function getMapPrefs(): MapPrefs {
  current ??= load();
  return current;
}

export function setMapPrefs(patch: Partial<MapPrefs>): void {
  current = { ...getMapPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // blocked storage: the change still applies for this page load
  }
  for (const l of listeners) l();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useMapPrefs(): MapPrefs {
  return useSyncExternalStore(subscribe, getMapPrefs);
}
