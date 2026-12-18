import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, size as sizeMw, useClick, useDismiss,
  useFloating, useInteractions, useListNavigation, useMergeRefs, useRole, useTransitionStatus, useTypeahead,
} from '@floating-ui/react';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import { theme } from '@/theme';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon';
import { popClass, popOrigin } from '@/shared/ui/pop';

import { collectOptions, shouldShrink, textOf } from '@/shared/ui/form/form-logic';
import { InputFrame } from '@/shared/ui/form/input-frame';
import f from '@/shared/ui/form/input-frame/input-frame.module.css';
import s from '../../select.module.css';
import { type SelectProps, type Value } from '../../select.types';
import { useIds } from '../../hooks/use-ids';
import { EDGE, GAP } from '../../select.constants';

export function ListboxSelect<T extends Value>({
  value, onChange, children, label, helperText, error, disabled, required, fullWidth, size = 'medium', margin = 'none',
  renderValue, menuMaxHeight, id: idProp, name, className, style, 'aria-label': ariaLabel, ref,
}: SelectProps<T>) {
  const ids = useIds(idProp, !!helperText);
  const options = collectOptions<T>(children);
  const selectedIndex = options.findIndex((o) => o.value === value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const labelsRef = useRef<(string | null)[]>([]);

  useLayoutEffect(() => {
    labelsRef.current = options.map((o) => (o.disabled ? null : textOf(o.label)));
  });

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating<HTMLElement>({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(GAP),
      flip({ padding: EDGE }),
      sizeMw({
        padding: EDGE,
        apply({ rects, availableHeight, elements }) {
          elements.floating.style.width = `${rects.reference.width}px`;
          elements.floating.style.setProperty('--menu-room', `${Math.floor(availableHeight)}px`);
        },
      }),
    ],
  });

  const commit = (i: number | null): void => {
    const o = i === null ? undefined : options[i];
    if (!o || o.disabled) return;
    if (o.value !== value) onChange(o.value);
    setOpen(false);
  };

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role: 'select' }),
    useListNavigation(context, {
      listRef, activeIndex, selectedIndex: selectedIndex < 0 ? null : selectedIndex, onNavigate: setActiveIndex, loop: true,
    }),
    useTypeahead(context, {
      listRef: labelsRef, activeIndex, selectedIndex: selectedIndex < 0 ? null : selectedIndex,
      // Closed: typing picks, as a native select does.
      onMatch: (i) => (open ? setActiveIndex(i) : commit(i)),
    }),
  ]);

  const { isMounted, status } = useTransitionStatus(context, {
    duration: { open: theme.motion.popMs, close: theme.motion.popOutMs },
  });

  const setRefs = useMergeRefs([setReference, setTrigger, ref]);
  const shown = selectedIndex >= 0 ? (renderValue ? renderValue(value) : options[selectedIndex].label) : renderValue?.(value);
  // Inside a dialog the list lives in the dialog too: a modal <dialog> is in
  // the top layer (it would cover the list), and a panel that closes on a
  // press outside itself must see a press on the list as inside.
  const portalRoot = trigger?.closest<HTMLElement>('dialog, [role="dialog"]') ?? undefined;

  return (
    <InputFrame
      id={ids.id}
      labelId={ids.labelId}
      helperId={ids.helperId}
      label={label}
      helperText={helperText}
      required={required}
      error={error}
      disabled={disabled}
      focused={open}
      shrink={shouldShrink({ focused: open, filled: selectedIndex >= 0, startAdornment: false })}
      size={size}
      margin={margin}
      fullWidth={fullWidth}
      flush
      className={className}
      style={style}
    >
      <button
        type="button"
        id={ids.id}
        ref={setRefs}
        name={name}
        disabled={disabled}
        className={cx(f.input, s.trigger)}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : cx(label ? ids.labelId : undefined, ids.valueId)}
        aria-describedby={ids.helperId}
        aria-invalid={error || undefined}
        aria-required={required || undefined}
        {...getReferenceProps()}
      >
        <span id={ids.valueId} className={s.value}>{shown ?? '​'}</span>
        <Icon name="chevronDown" className={cx(s.chevron, open && s.chevronOpen)} />
      </button>
      {isMounted && (
        <FloatingPortal root={portalRoot}>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={setFloating}
              style={{
                ...floatingStyles,
                '--pop-origin': popOrigin(context.placement),
                ...(typeof menuMaxHeight === 'number' && { '--menu-max': `${menuMaxHeight}px` }),
              } as CSSProperties}
              className={cx(s.menu, popClass, menuMaxHeight === 'none' && s.menuUncapped)}
              data-status={status}
              aria-labelledby={label ? ids.labelId : undefined}
              {...getFloatingProps()}
            >
              {options.map((o, i) => (
                <div
                  key={String(o.value)}
                  ref={(el) => { listRef.current[i] = el; }}
                  className={cx(s.item, i === activeIndex && s.active, i === selectedIndex && s.selected)}
                  tabIndex={i === activeIndex ? 0 : -1}
                  aria-disabled={o.disabled || undefined}
                  {...getItemProps({
                    active: i === activeIndex,
                    selected: i === selectedIndex,
                    onClick: () => commit(i),
                    onKeyDown: (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        commit(i);
                      }
                    },
                  })}
                >
                  <span className={s.itemLabel}>{o.label}</span>
                  {i === selectedIndex && <Icon name="check" className={s.check} />}
                </div>
              ))}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </InputFrame>
  );
}
