// The unlocked owner key, held in memory only for this page load. Reloading
// the page or pressing "lock" drops it.

import type { OwnerKey } from './crypto/keyfile';

let current: OwnerKey | null = null;
const listeners = new Set<() => void>();

export const unlockedKey = (): OwnerKey | null => current;

export function setUnlockedKey(k: OwnerKey | null): void {
  current?.priv.fill(0);
  current = k;
  listeners.forEach((fn) => fn());
}

export function onKeyChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
