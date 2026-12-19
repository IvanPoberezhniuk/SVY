import { useEffect } from 'react';

import { store } from '@/store';
import { useToast } from '@/shared/ui';

import { statusWatch } from '../status-toasts';

/** Toasts for what goes wrong on the payload by itself, on any screen. */
export function useStatusToasts(): void {
  const toast = useToast();
  useEffect(() => {
    const watch = statusWatch();
    watch(store.status);
    return store.on('status', () => watch(store.status).forEach(({ kind, text }) => toast[kind](text)));
  }, [toast]);
}
