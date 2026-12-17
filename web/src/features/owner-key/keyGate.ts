// Asks for the owner key in a small popover next to the button that needs
// it (View a session, Record), not in a dialog or a "go to Settings" toast.
// Components ask through useKeyGate(); <KeyGateHost/> (mounted once in App)
// shows the request. One popover at a time: a new request cancels the open
// one (it resolves false).
//
//   unlock:  a private key must be in memory (to decrypt a session). Uses
//            the key file on this phone + passphrase, or a dropped .svykey.
//   payload: the payload must hold a public key (to record). Sends this
//            phone's public key, or imports a dropped .svykey first.

import type { Placement } from '@floating-ui/react';

export type GateMode = 'unlock' | 'payload';

export interface GateOptions {
  mode: GateMode;
  /** The element the popover points at. */
  anchor: HTMLElement;
  placement?: Placement;
  /** Why it asks, shown above the fields (e.g. "sealed to another key"). */
  note?: string;
  /** Ignore the key on this phone: only a dropped file will do. */
  needFile?: boolean;
}

export interface GateRequest extends GateOptions { id: number }

let current: { req: GateRequest; resolve: (ok: boolean) => void } | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const publish = (): void => listeners.forEach((fn) => fn());

export function openGate(opts: GateOptions): { id: number; result: Promise<boolean> } {
  if (current) settleGate(current.req.id, false);
  const id = nextId++;
  const result = new Promise<boolean>((resolve) => {
    current = { req: { ...opts, id }, resolve };
  });
  publish();
  return { id, result };
}

/** true: the key is ready; false: cancelled (Escape, outside press, unmount). */
export function settleGate(id: number, ok: boolean): void {
  if (current?.req.id !== id) return;
  const { resolve } = current;
  current = null;
  resolve(ok);
  publish();
}

export const gateState = (): GateRequest | null => current?.req ?? null;

export function onGate(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
