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

import type { Placement, VirtualElement } from '@floating-ui/react';
import type { MouseEvent } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export type GateMode = 'unlock' | 'payload';

/** What the popover points at: an element, or a spot on one (clickAnchor). */
export type GateAnchor = HTMLElement | VirtualElement;

/** The spot that was clicked on `e.currentTarget`: the click's x across the
 *  element's height, so the popover opens under the pointer without covering
 *  the element. Kept as an offset into the element, so the popover follows it
 *  when the page scrolls. A keyboard "click" (no pointer) anchors to the
 *  element itself. */
export function clickAnchor(e: MouseEvent<HTMLElement>): GateAnchor {
  const el = e.currentTarget;
  if (e.detail === 0) return el;
  const dx = e.clientX - el.getBoundingClientRect().left;
  return {
    contextElement: el,
    getBoundingClientRect: () => {
      const r = el.getBoundingClientRect();
      const x = r.left + Math.min(Math.max(dx, 0), r.width);
      return { x, y: r.top, left: x, right: x, top: r.top, bottom: r.bottom, width: 0, height: r.height };
    },
  };
}

export interface GateOptions {
  mode: GateMode;
  /** What the popover points at. */
  anchor: GateAnchor;
  placement?: Placement;
  /** Why it asks, shown above the fields (e.g. "sealed to another key"). */
  note?: string;
  /** Ignore the key on this phone: only a dropped file will do. */
  needFile?: boolean;
  /** Work to finish before the popover closes (e.g. fetch the session). Runs
   *  after the key is ready; the popover shows a loader and cannot be dismissed. */
  then?: () => Promise<void>;
}

export interface GateRequest extends GateOptions { id: number }

let resolveCurrent: ((ok: boolean) => void) | null = null;
let nextId = 1;
const gateStore = createStore<{ req: GateRequest | null }>()(() => ({ req: null }));

export const gateState = (): GateRequest | null => gateStore.getState().req;

export function openGate(opts: GateOptions): { id: number; result: Promise<boolean> } {
  const open = gateState();
  if (open) settleGate(open.id, false);
  const id = nextId++;
  const result = new Promise<boolean>((resolve) => {
    resolveCurrent = resolve;
  });
  gateStore.setState({ req: { ...opts, id } });
  return { id, result };
}

/** true: the key is ready; false: cancelled (Escape, outside press, unmount). */
export function settleGate(id: number, ok: boolean): void {
  if (gateState()?.id !== id) return;
  const resolve = resolveCurrent;
  resolveCurrent = null;
  gateStore.setState({ req: null });
  resolve?.(ok);
}

export const useGateRequest = (): GateRequest | null => useStore(gateStore, (s) => s.req);
