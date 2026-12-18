// MUI Select (outlined) with our own listbox popup:
//   <Select label="Mode" value={mode} onChange={setMode}>
//     <MenuItem value="passive">passive</MenuItem>
//   </Select>
// The popup is positioned by Floating UI (flips above near the bottom edge,
// as wide as the field, never taller than the room left), keyboard: arrows,
// Home/End, typeahead, Enter/Space picks, Escape/Tab/outside press closes.
// `native` keeps the same field but opens the OS picker.

import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, size as sizeMw, useClick, useDismiss,
  useFloating, useInteractions, useListNavigation, useMergeRefs, useRole, useTransitionStatus, useTypeahead,
} from '@floating-ui/react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';

import { theme } from '@/theme';

import { cx } from '../../lib/cx';
import { Icon } from '../Icon';
import { popClass, popOrigin } from '../pop';
import { collectOptions, shouldShrink, textOf, type FieldMargin, type FieldSize } from './formLogic';
import { InputFrame } from './InputFrame';
import f from './InputFrame.module.css';
import s from './Select.module.css';

type Value = string | number;

export interface SelectProps<T extends Value> {
  value: T;
  onChange: (value: T) => void;
  /** <MenuItem value=…> elements. */
  children: ReactNode;
  label?: ReactNode;
  helperText?: ReactNode;
  error?: boolean;
  disabled?: boolean;
  required?: boolean;
  fullWidth?: boolean;
  size?: FieldSize;
  margin?: FieldMargin;
  /** What the closed field shows; default: the chosen item's content. */
  renderValue?: (value: T) => ReactNode;
  /** Popup height (px) before it scrolls; default theme.size.menuMaxHeight.
   *  'none': as tall as its items, for a short fixed list. Either way it never
   *  grows past the room left on screen (it scrolls then). */
  menuMaxHeight?: number | 'none';
  /** Open the OS picker (plain <select>) instead of our list. */
  native?: boolean;
  id?: string;
  name?: string;
  className?: string;
  style?: CSSProperties;
  /** For a Select without a visible label. */
  'aria-label'?: string;
  ref?: Ref<HTMLElement>;
}

const GAP = parseInt(theme.space[2], 10);
const EDGE = parseInt(theme.space[4], 10);

export function Select<T extends Value>(props: SelectProps<T>) {
  return props.native ? <NativeSelect {...props} /> : <ListboxSelect {...props} />;
}

/** One option of a Select. Rendered by the Select, not on its own. */
export function MenuItem<T extends Value>(_props: { value: T; disabled?: boolean; children?: ReactNode }) {
  return null;
}

function useIds(idProp: string | undefined, helper: boolean) {
  const auto = useId();
  const id = idProp ?? auto;
  return { id, labelId: `${id}-label`, valueId: `${id}-value`, helperId: helper ? `${id}-helper` : undefined };
}

function ListboxSelect<T extends Value>({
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

function NativeSelect<T extends Value>({
  value, onChange, children, label, helperText, error, disabled, required, fullWidth, size = 'medium', margin = 'none',
  id: idProp, name, className, style, 'aria-label': ariaLabel, ref,
}: SelectProps<T>) {
  const ids = useIds(idProp, !!helperText);
  const options = collectOptions<T>(children);
  const [focused, setFocused] = useState(false);
  const selectedIndex = options.findIndex((o) => o.value === value);
  return (
    <InputFrame
      id={ids.id}
      helperId={ids.helperId}
      label={label}
      helperText={helperText}
      required={required}
      error={error}
      disabled={disabled}
      focused={focused}
      shrink={shouldShrink({ focused, filled: selectedIndex >= 0, startAdornment: false })}
      size={size}
      margin={margin}
      fullWidth={fullWidth}
      flush
      className={className}
      style={style}
    >
      <select
        id={ids.id}
        ref={ref as Ref<HTMLSelectElement>}
        name={name}
        disabled={disabled}
        required={required}
        className={cx(f.input, s.trigger, s.native)}
        aria-label={ariaLabel}
        aria-describedby={ids.helperId}
        aria-invalid={error || undefined}
        value={selectedIndex < 0 ? '' : String(selectedIndex)}
        onChange={(e) => {
          const o = options[Number(e.target.value)];
          if (o) onChange(o.value);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {selectedIndex < 0 && <option value="" disabled hidden />}
        {options.map((o, i) => (
          <option key={String(o.value)} value={String(i)} disabled={o.disabled}>{textOf(o.label)}</option>
        ))}
      </select>
      <Icon name="chevronDown" className={cx(s.chevron, s.nativeChevron)} />
    </InputFrame>
  );
}
