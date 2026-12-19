// The toast stack. Mounted once in App, next to <ModalHost/>: under the HUD
// below md, in the bottom right corner from md.

import { useToasts } from '../toast';

import { ToastStack } from './components/toast-stack';
import { type ToasterProps } from './toaster.types';

/** The stack is mounted only while it has toasts, so being held open ends with it. */
export function Toaster({ besideFabs }: ToasterProps) {
  const toasts = useToasts();
  return toasts.length > 0 ? <ToastStack toasts={toasts} besideFabs={besideFabs} /> : null;
}
