import { useState } from 'react';

/**
 * Button label that shows "<verb> NN%" while a slow scrypt step runs.
 * `run(verb, fn)` passes fn a progress callback and restores the label after.
 */
export function useProgressLabel(idle: string) {
  const [label, setLabel] = useState(idle);
  const [busy, setBusy] = useState(false);
  const run = async <T,>(verb: string, fn: (p: (f: number) => void) => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await fn((f) => setLabel(`${verb} ${Math.round(f * 100)}%`));
    } finally {
      setBusy(false);
      setLabel(idle);
    }
  };
  return { label, busy, run };
}
