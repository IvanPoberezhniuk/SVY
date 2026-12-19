import { useStore } from 'zustand';

import type { OwnerKey } from '@/core/crypto/keyfile';
import { keyStore } from '@/core/keys';

/** The owner key unlocked in memory for this page load, or null. */
export const useUnlockedKey = (): OwnerKey | null => useStore(keyStore, (s) => s.key);
