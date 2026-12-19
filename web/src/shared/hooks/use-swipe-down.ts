// Swipe-down-to-close for a bottom sheet (the AP drawers below md). Spread
// `handlers` on the sheet's header (give it `touch-action: none`) and apply
// `dy` as a translateY on the sheet while it follows the finger. A tap still
// reaches the header's buttons: the pointer is captured, and the click after
// a drag swallowed, only once it has really moved.

import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';

/** Movement under this (px) is still a tap. */
const SLOP = 6;
/** Released past this (px), or flicked faster than FLICK (px/ms), it closes. */
const CLOSE_AT = 64;
const FLICK = 0.5;

export function useSwipeDown(onClose: () => void) {
  const [dy, setDy] = useState(0);
  const start = useRef<{ y: number; t: number } | null>(null);
  const dragged = useRef(false);

  const end = (e: PointerEvent<HTMLElement>, cancel: boolean): void => {
    const s = start.current;
    if (!s) return;
    start.current = null;
    const d = Math.max(0, e.clientY - s.y);
    const v = d / Math.max(1, performance.now() - s.t);
    setDy(0);
    // A drag's own click (if the browser sends one) comes right after this
    // event; any later click is a new tap again.
    window.setTimeout(() => { dragged.current = false; }, 0);
    if (!cancel && dragged.current && (d > CLOSE_AT || (v > FLICK && d > SLOP * 2))) onClose();
  };

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>): void => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      start.current = { y: e.clientY, t: performance.now() };
      dragged.current = false;
    },
    onPointerMove: (e: PointerEvent<HTMLElement>): void => {
      const s = start.current;
      if (!s) return;
      const d = e.clientY - s.y;
      if (!dragged.current) {
        if (Math.abs(d) < SLOP) return;
        dragged.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      setDy(Math.max(0, d));
    },
    onPointerUp: (e: PointerEvent<HTMLElement>): void => end(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>): void => end(e, true),
    // The click that ends a drag is not a tap on the title.
    onClickCapture: (e: MouseEvent<HTMLElement>): void => {
      if (!dragged.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  return { dy, dragging: dy > 0, handlers };
}
