import { useEffect, useState, type RefObject } from 'react';

/** True while the user is on the element: mouse over it, keyboard focus in
 *  it, or tapped (until a tap outside). Native listeners: React's
 *  onPointerLeave is lost when the child under the pointer is removed. */
export function useEngaged(ref: RefObject<HTMLElement | null>): boolean {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [tapped, setTapped] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const off = new AbortController();
    const { signal } = off;
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setHover(true); }, { signal });
    el.addEventListener('pointerleave', () => setHover(false), { signal });
    el.addEventListener('focusin', (e) => setFocus((e.target as Element).matches(':focus-visible')), { signal });
    el.addEventListener('focusout', () => setFocus(false), { signal });
    // click, not pointerup: the stack must not move under an unfinished tap.
    el.addEventListener('click', (e) => {
      const touch = (e as PointerEvent).pointerType !== 'mouse' && e.detail > 0;
      if (touch && !(e.target as Element).closest('button')) setTapped(true);
    }, { signal });
    // capture: the map and panels stop the event from bubbling.
    document.addEventListener('pointerdown', (e) => { if (!el.contains(e.target as Node)) setTapped(false); }, { signal, capture: true });
    return () => off.abort();
  }, [ref]);

  return hover || focus || tapped;
}
