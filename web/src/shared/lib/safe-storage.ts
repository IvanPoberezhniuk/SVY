// Web Storage for zustand `persist` that never throws and keeps each value
// in its own plain format (no `{ state, version }` wrapper), so values saved
// before a store moved to zustand still load. Blocked or full storage: the
// change still applies for this page load. Corrupt text: `parse` decides
// (normally the defaults).

import type { PersistStorage, StorageValue } from 'zustand/middleware';

export function safeStorage<S>(
  parse: (text: string | null) => S,
  serialize: (state: S) => string,
  area: () => Storage = () => localStorage,
): PersistStorage<S> {
  return {
    getItem: (name): StorageValue<S> | null => {
      try {
        return { state: parse(area().getItem(name)), version: 0 };
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        area().setItem(name, serialize(value.state));
      } catch {
        // blocked or full storage
      }
    },
    removeItem: (name) => {
      try {
        area().removeItem(name);
      } catch {
        // ignore
      }
    },
  };
}

/** Another tab changed `key` in localStorage: load it into this tab's store too. */
export function followOtherTabs(key: string, rehydrate: () => unknown): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('storage', (e) => {
    if (e.key === key) void rehydrate();
  });
}
