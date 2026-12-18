// Promise-based key popover for components (see key-gate.ts):
//
//   const gate = useKeyGate();
//   if (!(await gate.unlock(e.currentTarget))) return;
//
// Resolves at once when the key is already there (after `then`, if given). A request still open when
// its component unmounts is cancelled.

import { useCallback, useEffect, useMemo, useRef } from 'react';

import { loadKeyFileLocal } from '@/core/crypto/keyfile';
import { unlockedKey } from '@/core/keys';

import { openGate, settleGate, type GateAnchor, type GateOptions } from '../key-gate';

type Ask = (anchor: GateAnchor,opts?: Omit<GateOptions, 'mode' | 'anchor'>) => Promise<boolean>;

export function useKeyGate(): { unlock: Ask; payload: Ask } {
  const owned = useRef(new Set<number>());
  useEffect(() => {
    const ids = owned.current;
    return () => {
      ids.forEach((id) => settleGate(id, false));
      ids.clear();
    };
  }, []);
  const ask = useCallback((opts: GateOptions): Promise<boolean> => {
    const { id, result } = openGate(opts);
    owned.current.add(id);
    return result.finally(() => owned.current.delete(id));
  }, []);
  return useMemo(() => ({
    // Key already there: no popover, just the follow-up work (its error rejects).
    unlock: async (anchor, o) => {
      if (!unlockedKey() || o?.needFile) return ask({ ...o, mode: 'unlock', anchor });
      await o?.then?.();
      return true;
    },
    payload: (anchor, o) => ask({ ...o, mode: 'payload', anchor }),
  }), [ask]);
}

/** True if this phone holds a key file (unlocking then needs only the passphrase). */
export const hasLocalKey = (): boolean => loadKeyFileLocal() !== null;
