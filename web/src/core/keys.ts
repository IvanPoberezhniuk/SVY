// The unlocked owner key, held in memory only for this page load. Reloading
// the page or pressing "lock" drops it; the dropped private key is zeroed.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import type { OwnerKey } from './crypto/keyfile';

const keyStore = createStore<{ key: OwnerKey | null }>()(() => ({ key: null }));

export const unlockedKey = (): OwnerKey | null => keyStore.getState().key;

export function setUnlockedKey(k: OwnerKey | null): void {
  const old = unlockedKey();
  if (old !== k) old?.priv.fill(0);
  keyStore.setState({ key: k });
}

/** The owner key unlocked in memory for this page load, or null. */
export const useUnlockedKey = (): OwnerKey | null => useStore(keyStore, (s) => s.key);
