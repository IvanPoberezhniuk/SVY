// Makes sure the owner key is unlocked before a session is opened, asking for
// the passphrase in our prompt dialog (masked input) if needed.

import { useCallback } from 'react';

import { loadKeyFileLocal } from '@/core/crypto/keyfile';
import { unlockedKey } from '@/core/keys';
import { errMsg } from '@/shared/lib/errors';
import { toast, usePrompt } from '@/shared/ui';

import { unlockStored } from './ownerKey';

/** Returns `ensureUnlocked()`: resolves `true` once a key is unlocked, `false` if not (no key, cancelled, wrong passphrase). */
export function useEnsureUnlocked(): () => Promise<boolean> {
  const prompt = usePrompt();
  return useCallback(async () => {
    if (unlockedKey()) return true;
    if (!loadKeyFileLocal()) {
      toast('no owner key on this phone — Settings → Owner key', 'err');
      return false;
    }
    const pass = await prompt({
      title: 'Unlock owner key',
      message: 'Passphrase to unlock the owner key on this phone.',
      inputType: 'password',
      placeholder: 'passphrase',
      autoComplete: 'current-password',
      confirmLabel: 'Unlock',
    });
    if (pass === null) return false;
    try {
      await unlockStored(pass);
      return true;
    } catch (e) {
      toast(errMsg(e), 'err');
      return false;
    }
  }, [prompt]);
}
