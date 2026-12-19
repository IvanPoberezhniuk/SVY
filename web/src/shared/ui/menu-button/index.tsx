// A button that opens a short menu of actions (role="menu"):
//   <MenuButton label={<><Icon name="download" />Download</>} items={[{ key: 'csv', label: 'CSV', hint: '…', onSelect }]} />
// Same popup look as Select. Floating UI places it (flips near the edges);
// keyboard: arrows, Home/End, typeahead, Enter/Space runs, Escape/Tab/outside closes.

import { flip, FloatingFocusManager, FloatingPortal, offset, shift } from '@floating-ui/react';
import { type ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import { buttonClass, type ButtonLook } from '../button-class';
import { Icon } from '../icon';
import s from './menu-button.module.css';
import { popClass } from '../pop';
import { usePopupList } from '../popup-list';
import { tipFrom } from '../tip';

import { type MenuAction } from './menu-button.types';
import { EDGE, GAP } from './menu-button.constants';

export function MenuButton({
  label, items, look, className, disabled, title, align = 'start', 'aria-label': ariaLabel,
}: {
  label: ReactNode;
  items: MenuAction[];
  look?: ButtonLook;
  /** Which button edge the menu lines up with, and grows from / shrinks into.
   *  'end' for a button at the right edge of the screen. */
  align?: 'start' | 'end';
  className?: string;
  disabled?: boolean;
  /** Native tooltip; defaults to the aria-label. */
  title?: string;
  'aria-label'?: string;
}) {
  const {
    open, setOpen, activeIndex, setReference, setFloating, context, isMounted, status, popStyle,
    getReferenceProps, getFloatingProps, itemProps,
  } = usePopupList<HTMLButtonElement>({
    role: 'menu',
    placement: `bottom-${align}`,
    middleware: [offset(GAP), flip({ padding: EDGE }), shift({ padding: EDGE })],
    labels: items.map((i) => i.label),
    disabled,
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
        title={title ?? tipFrom(ariaLabel)}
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
              style={popStyle}
              className={cx(s.menu, popClass, align === 'end' && s.exitRight)}
              data-status={status}
              {...getFloatingProps()}
            >
              {items.map((a, i) => (
                <div
                  key={a.key}
                  role={a.checked === undefined ? 'menuitem' : 'menuitemradio'}
                  aria-checked={a.checked}
                  className={cx(s.item, i === activeIndex && s.active)}
                  {...itemProps(i, () => run(a))}
                >
                  <span className={s.label}>
                    {a.checked !== undefined && <Icon name="check" className={cx(s.check, !a.checked && s.unchecked)} />}
                    {a.label}
                  </span>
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
