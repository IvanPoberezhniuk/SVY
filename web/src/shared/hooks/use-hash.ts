// The location hash as React state (#live, #sessions/18 ...): works on any
// static host. Pure helpers split it into the route and the rest.

import { useSyncExternalStore } from 'react';

const subscribe = (cb: () => void): (() => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

const read = (): string => location.hash;

/** The current hash, "#..." or "". */
export function useHash(): string {
  return useSyncExternalStore(subscribe, read);
}

/** "#sessions/18" -> { head: "sessions", sub: "18" }; "#live" -> { head: "live", sub: null }. */
export function splitHash(hash: string): { head: string; sub: string | null } {
  const h = hash.replace(/^#/, '');
  const i = h.indexOf('/');
  return i < 0 ? { head: h, sub: null } : { head: h.slice(0, i), sub: h.slice(i + 1) || null };
}

/** Device session id from "#sessions/18", else null. */
export function sessionIdFromHash(hash: string): number | null {
  const { head, sub } = splitHash(hash);
  return head === 'sessions' && sub !== null && /^\d{1,9}$/.test(sub) ? Number(sub) : null;
}
