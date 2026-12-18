import { useSyncExternalStore } from 'react';

import { onKeyChange, unlockedKey } from '@/core/keys';
import type { OwnerKey } from '@/core/crypto/keyfile';

/** The owner key unlocked in memory for this page load, or null. */
export function useUnlockedKey(): OwnerKey | null {
  return useSyncExternalStore(onKeyChange, unlockedKey);
}
