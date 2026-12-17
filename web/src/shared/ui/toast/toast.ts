// One short message at a time, callable from anywhere (event handlers,
// async code). <Toaster/> renders it. The last message stays in the state
// after it hides, so it can fade out with its text.

export interface ToastState {
  text: string;
  kind: 'info' | 'err';
  visible: boolean;
}

let state: ToastState = { text: '', kind: 'info', visible: false };
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: ToastState): void {
  state = next;
  listeners.forEach((fn) => fn());
}

export function toast(text: string, kind: ToastState['kind'] = 'info'): void {
  clearTimeout(timer);
  set({ text, kind, visible: true });
  timer = setTimeout(() => set({ ...state, visible: false }), kind === 'err' ? 5000 : 2500);
}

export const toastState = (): ToastState => state;

export function onToast(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
