// One short message at a time, callable from anywhere (event handlers,
// async code). <Toaster/> renders it. The last message stays in the state
// after it hides, so it can fade out with its text.

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { errMsg } from '@/shared/lib/errors';

export interface ToastState {
  text: string;
  kind: 'info' | 'err';
  visible: boolean;
}

const toastStore = createStore<ToastState>()(() => ({ text: '', kind: 'info', visible: false }));
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, kind: ToastState['kind'] = 'info'): void {
  clearTimeout(timer);
  toastStore.setState({ text, kind, visible: true });
  timer = setTimeout(() => toastStore.setState({ visible: false }), kind === 'err' ? 5000 : 2500);
}

/** An error toast with the error's message, after `prefix: ` when given. */
export function toastError(e: unknown, prefix?: string): void {
  toast(prefix ? `${prefix}: ${errMsg(e)}` : errMsg(e), 'err');
}

/** Copies `text` and says so; resolves whether it worked. */
export function copyText(text: string, okMsg: string): Promise<boolean> {
  return navigator.clipboard.writeText(text).then(
    () => { toast(okMsg); return true; },
    () => { toast('copy failed', 'err'); return false; },
  );
}

export const useToastState = (): ToastState => useStore(toastStore);
