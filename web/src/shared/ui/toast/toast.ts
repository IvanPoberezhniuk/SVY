// Stack of short messages. Components report through useToast(); code outside
// them uses the same `toast` object. <Toaster/> renders the stack and runs the
// auto-dismiss timers (they pause under the pointer).
//   const toast = useToast();
//   toast.success('saved');  toast.error(e, 'cannot open');

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { errMsg } from '@/shared/lib/errors';
import { theme } from '@/theme';

export type ToastKind = 'info' | 'success' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
  /** Goes up when the same message comes again: its timer starts over. */
  seq: number;
  /** Fading out; gone after motion.popOutMs. */
  closing: boolean;
}

/** More than this and the oldest is dropped. */
export const MAX_TOASTS = 20;

let nextId = 1;
/** Oldest first. */
const toastStore = createStore<{ items: readonly ToastItem[] }>()(() => ({ items: [] }));

const update = (fn: (items: readonly ToastItem[]) => readonly ToastItem[]): void =>
  toastStore.setState(({ items }) => ({ items: fn(items) }));

/** The same message still on screen is refreshed, not repeated. */
function show(kind: ToastKind, text: string): number {
  const same = toastState().find((t) => !t.closing && t.kind === kind && t.text === text);
  if (same) {
    update((items) => items.map((t) => (t.id === same.id ? { ...t, seq: t.seq + 1 } : t)));
    return same.id;
  }
  const id = nextId++;
  update((items) => [...items, { id, kind, text, seq: 0, closing: false }].slice(-MAX_TOASTS));
  return id;
}

function dismiss(id: number): void {
  if (!toastState().some((t) => t.id === id && !t.closing)) return;
  update((items) => items.map((t) => (t.id === id ? { ...t, closing: true } : t)));
  setTimeout(() => update((items) => items.filter((t) => t.id !== id)), theme.motion.popOutMs);
}

/** Each kind returns the toast's id, for dismiss(). */
export const toast = {
  info: (text: string): number => show('info', text),
  success: (text: string): number => show('success', text),
  warn: (text: string): number => show('warn', text),
  /** A text or anything thrown, after `prefix: ` when given. */
  error: (e: unknown, prefix?: string): number => show('error', prefix ? `${prefix}: ${errMsg(e)}` : errMsg(e)),
  dismiss,
} as const;

/** The toast functions for a component; the object never changes. */
export const useToast = (): typeof toast => toast;

/** Copies `text` and says so; resolves whether it worked. */
export function copyText(text: string, okMsg: string): Promise<boolean> {
  return navigator.clipboard.writeText(text).then(
    () => { toast.success(okMsg); return true; },
    () => { toast.error('copy failed'); return false; },
  );
}

export const toastState = (): readonly ToastItem[] => toastStore.getState().items;

export const useToasts = (): readonly ToastItem[] => useStore(toastStore, (s) => s.items);
