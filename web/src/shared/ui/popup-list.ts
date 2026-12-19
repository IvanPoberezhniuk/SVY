// The Floating UI wiring shared by Select (listbox) and MenuButton (menu):
// open state, placement, click / dismiss / role, arrow keys with loop,
// typeahead, the grow animation status, and per-item props (Enter or Space
// picks, as a click does).
//
//   const { setReference, setFloating, getReferenceProps, … } = usePopupList(…);  (destructure: the
//   React Compiler lint treats a returned object holding ref setters as a ref)
//   <button ref={setReference} {...getReferenceProps()} />
//   {isMounted && <div ref={setFloating} style={popStyle} data-status={status} {...getFloatingProps()}>
//     {items.map((it, i) => <div key={…} {...itemProps(i, () => pick(it))} />)}

import {
  autoUpdate, useClick, useDismiss, useFloating, useInteractions, useListNavigation, useRole, useTransitionStatus,
  useTypeahead, type Middleware, type Placement,
} from '@floating-ui/react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

import { theme } from '@/theme';

import { popOrigin } from './pop';

export interface PopupListOptions {
  role: 'select' | 'menu';
  placement: Placement;
  middleware: Middleware[];
  /** Typeahead text of each item; null skips it (disabled). */
  labels: (string | null)[];
  disabled?: boolean;
  /** The chosen item (listbox): the list opens on it and marks it selected. */
  selectedIndex?: number | null;
  /** Typing while closed (a native select picks the match). */
  onClosedMatch?: (index: number) => void;
}

export function usePopupList<R extends HTMLElement>({
  role, placement, middleware, labels, disabled, selectedIndex, onClosedMatch,
}: PopupListOptions) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const labelsRef = useRef<(string | null)[]>([]);
  useLayoutEffect(() => {
    labelsRef.current = labels;
  });

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating<R>({
    open, onOpenChange: setOpen, placement, whileElementsMounted: autoUpdate, middleware,
  });

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role }),
    useListNavigation(context, { listRef, activeIndex, selectedIndex, onNavigate: setActiveIndex, loop: true }),
    useTypeahead(context, {
      listRef: labelsRef, activeIndex, selectedIndex,
      onMatch: (i) => (open ? setActiveIndex(i) : onClosedMatch?.(i)),
    }),
  ]);

  const { isMounted, status } = useTransitionStatus(context, {
    duration: { open: theme.motion.popMs, close: theme.motion.popOutMs },
  });

  /** Props for item `i`: ref, roving tabIndex, and `pick` on click / Enter / Space. */
  const itemProps = (i: number, pick: () => void) => ({
    ref: (el: HTMLElement | null) => { listRef.current[i] = el; },
    tabIndex: i === activeIndex ? 0 : -1,
    ...getItemProps({
      ...(selectedIndex !== undefined && { active: i === activeIndex, selected: i === selectedIndex }),
      onClick: pick,
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick();
        }
      },
    }),
  });

  /** Floating position plus the grow origin facing the trigger. */
  const popStyle = { ...floatingStyles, '--pop-origin': popOrigin(context.placement) } as CSSProperties;

  return {
    open, setOpen, activeIndex, setReference, setFloating, context, isMounted, status, popStyle, getReferenceProps, getFloatingProps, itemProps,
  };
}
