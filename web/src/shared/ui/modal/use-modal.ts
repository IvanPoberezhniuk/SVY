// Promise-based dialogs for components: no open/close state in the caller.
//
//   const confirm = useConfirm();
//   if (!(await confirm({ title: 'Delete session', tone: 'danger' }))) return;
//
// A request still open (or queued) when its component unmounts is cancelled,
// so the dialog never outlives the screen that asked and the awaiting
// handler resolves (false / null) instead of hanging.

import { useCallback, useEffect, useRef } from 'react';

import { cancelModal, openConfirm, openPrompt, type ConfirmOptions, type PromptOptions } from './modal';

function useOwnedRequests(): { track: <T>(r: { id: number; result: Promise<T> }) => Promise<T> } {
  const owned = useRef(new Set<number>());
  useEffect(() => {
    const ids = owned.current;
    return () => {
      ids.forEach(cancelModal);
      ids.clear();
    };
  }, []);
  const track = useCallback(<T>({ id, result }: { id: number; result: Promise<T> }): Promise<T> => {
    owned.current.add(id);
    return result.finally(() => owned.current.delete(id));
  }, []);
  return { track };
}

/** Our confirm dialog; resolves `true` on confirm, `false` on cancel. */
export function useConfirm(): (opts: ConfirmOptions) => Promise<boolean> {
  const { track } = useOwnedRequests();
  return useCallback((opts: ConfirmOptions) => track(openConfirm(opts)), [track]);
}

/** Our prompt dialog; resolves the typed text, or `null` on cancel. */
export function usePrompt(): (opts: PromptOptions) => Promise<string | null> {
  const { track } = useOwnedRequests();
  return useCallback((opts: PromptOptions) => track(openPrompt(opts)), [track]);
}
