import { useCallback, useLayoutEffect, useRef, type RefCallback, type UIEvent } from 'react';

/** How near the end (px) still counts as being at the bottom. */
const SLACK_PX = 4;

/**
 * Terminal-style scrolling for a list that grows at the end: it stays on the
 * newest line unless the user scrolled up, and follows again once they scroll
 * back down. Spread the result on the scrolling element.
 */
export function useStickToBottom<T extends HTMLElement>(): { ref: RefCallback<T>; onScroll: (e: UIEvent<T>) => void } {
  const node = useRef<T | null>(null);
  const atBottom = useRef(true);

  const stick = useCallback(() => {
    const el = node.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, []);

  // A new element (card unfolded, first line) starts at the end. The observer
  // covers what no render reports: the tab shown again, the window resized.
  const ref = useCallback((el: T) => {
    node.current = el;
    atBottom.current = true;
    const ro = new ResizeObserver(stick);
    ro.observe(el);
    return () => {
      ro.disconnect();
      node.current = null;
    };
  }, [stick]);

  // Every render: the store mutates its lists in place, so there is no value
  // to depend on.
  useLayoutEffect(stick);

  const onScroll = useCallback((e: UIEvent<T>) => {
    const el = e.currentTarget;
    if (el.clientHeight === 0) return; // hidden tab: not the user scrolling
    atBottom.current = el.scrollTop + el.clientHeight >= el.scrollHeight - SLACK_PX;
  }, []);

  return { ref, onScroll };
}
