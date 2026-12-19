import { flip, FloatingFocusManager, FloatingPortal, offset, size as sizeMw, useMergeRefs } from '@floating-ui/react';
import { useState, type CSSProperties } from 'react';

import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon';
import { popClass } from '@/shared/ui/pop';
import { usePopupList } from '@/shared/ui/popup-list';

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
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);

  const commit = (i: number | null): void => {
    const o = i === null ? undefined : options[i];
    if (!o || o.disabled) return;
    if (o.value !== value) onChange(o.value);
    setOpen(false);
  };

  const {
    open, setOpen, activeIndex, setReference, setFloating, context, isMounted, status, popStyle,
    getReferenceProps, getFloatingProps, itemProps,
  } = usePopupList<HTMLElement>({
    role: 'select',
    placement: 'bottom-start',
    labels: options.map((o) => (o.disabled ? null : textOf(o.label))),
    disabled,
    selectedIndex: selectedIndex < 0 ? null : selectedIndex,
    // Closed: typing picks, as a native select does.
    onClosedMatch: commit,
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
                ...popStyle,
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
                  className={cx(s.item, i === activeIndex && s.active, i === selectedIndex && s.selected)}
                  aria-disabled={o.disabled || undefined}
                  {...itemProps(i, () => commit(i))}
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
