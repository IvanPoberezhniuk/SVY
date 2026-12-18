// React bindings for the live store. Components subscribe to the topics they
// render; the store itself stays framework-free.

import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import type { Link } from '@/core/api';

import { store, type Store, type Topic } from './live-store';

/** Re-renders when any of `topics` changes and returns `read(store)`. */
export function useLive<T>(topics: readonly Topic[], read: (s: Store) => T): T {
  const key = topics.join();
  const subscribe = useCallback((cb: () => void) => {
    const offs = key.split(',').map((t) => store.on(t as Topic, cb));
    return () => offs.forEach((off) => off());
  }, [key]);
  const snapshot = useCallback(() => key.split(',').map((t) => store.rev(t as Topic)).join(), [key]);
  useSyncExternalStore(subscribe, snapshot);
  return read(store);
}

export const useStatus = () => useLive(['status'], (s) => s.status);

export const useLink = () =>
  useLive(['link'], (s) => ({ link: s.link, error: s.linkError, name: s.deviceName, full: s.full }));

/**
 * Calls `fn` on mount and every time the link settles (connected or down),
 * e.g. to reload data that only the USB link can fetch.
 */
export function useOnLinkSettled(fn: (link: Link) => void): void {
  const { link } = useLink();
  const onSettled = useEffectEvent(fn);
  useEffect(() => {
    if (link !== 'connecting') onSettled(link);
  }, [link]);
}
