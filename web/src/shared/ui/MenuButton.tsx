// A button that opens a short menu of actions (role="menu"):
//   <MenuButton label={<><Icon name="download" />Download</>} items={[{ key: 'csv', label: 'CSV', hint: '…', onSelect }]} />
// Same popup look as Select. Floating UI places it (flips near the edges);
// keyboard: arrows, Home/End, typeahead, Enter/Space runs, Escape/Tab/outside closes.

import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift, useClick, useDismiss, useFloating,
  useInteractions, useListNavigation, useRole, useTransitionStatus, useTypeahead,
} from '@floating-ui/react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { theme } from '@/theme';

import { cx } from '../lib/cx';
import { buttonClass, type ButtonLook } from './buttonClass';
import { Icon } from './Icon';
import s from './MenuButton.module.css';
import { popClass, popOrigin } from './pop';

export interface MenuAction {
  key: string;
  label: string;
  /** One dim line under the label: what the action gives. */
  hint?: string;
  onSelect: () => void;
}

const GAP = parseInt(theme.space[2], 10);
const EDGE = parseInt(theme.space[4], 10);

export function MenuButton({ label, items, look, className, disabled, 'aria-label': ariaLabel }: {
  label: ReactNode;
  items: MenuAction[];
  look?: ButtonLook;
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const labelsRef = useRef<(string | null)[]>([]);
  useLayoutEffect(() => {
    labelsRef.current = items.map((i) => i.label);
  });

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating<HTMLButtonElement>({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [offset(GAP), flip({ padding: EDGE }), shift({ padding: EDGE })],
  });

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role: 'menu' }),
    useListNavigation(context, { listRef, activeIndex, onNavigate: setActiveIndex, loop: true }),
    useTypeahead(context, { listRef: labelsRef, activeIndex, onMatch: (i) => open && setActiveIndex(i) }),
  ]);

  const { isMounted, status } = useTransitionStatus(context, {
    duration: { open: theme.motion.popMs, close: theme.motion.popOutMs },
  });

  const run = (a: MenuAction): void => {
    setOpen(false);
    a.onSelect();
  };

  return (
    <>
      <button
        type="button"
        ref={setReference}
        disabled={disabled}
        aria-label={ariaLabel}
        className={buttonClass(look ?? {}, className)}
        {...getReferenceProps()}
      >
        {label}
        <Icon name="chevronDown" className={cx(s.chevron, open && s.chevronOpen)} />
      </button>
      {isMounted && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={setFloating}
              style={{ ...floatingStyles, '--pop-origin': popOrigin(context.placement) } as CSSProperties}
              className={cx(s.menu, popClass)}
              data-status={status}
              {...getFloatingProps()}
            >
              {items.map((a, i) => (
                <div
                  key={a.key}
                  ref={(el) => { listRef.current[i] = el; }}
                  role="menuitem"
                  tabIndex={i === activeIndex ? 0 : -1}
                  className={cx(s.item, i === activeIndex && s.active)}
                  {...getItemProps({
                    onClick: () => run(a),
                    onKeyDown: (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        run(a);
                      }
                    },
                  })}
                >
                  <span className={s.label}>{a.label}</span>
                  {a.hint && <span className={s.hint}>{a.hint}</span>}
                </div>
              ))}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
