// MUI ToggleButtonGroup (exclusive): a capsule of equal buttons, the chosen
// one on an accent pill that slides to the button you pick. The app's tab
// bar is the same component: one look, one hover, one slide everywhere.
// Always one value: a press on the chosen button keeps it.
//   <ToggleButtonGroup value={view} onChange={setView} aria-label="View">
//     <ToggleButton value="2d">2D</ToggleButton>
//   </ToggleButtonGroup>
// Navigation: give each ToggleButton an `href` (it renders a link with
// aria-current), and `bare` when an island around it draws the capsule.

import { Children, createContext, isValidElement, useContext, type CSSProperties, type ReactNode } from 'react';

import { cx } from '../../lib/cx';
import type { FieldSize } from './formLogic';
import s from './ToggleButtonGroup.module.css';

type Value = string | number;

const Group = createContext<{ value: Value; onChange?: (v: Value) => void; disabled: boolean } | null>(null);

export interface ToggleButtonGroupProps<T extends Value> {
  value: T;
  /** Optional for links (`href` on every button): the URL change picks. */
  onChange?: (value: T) => void;
  children: ReactNode;
  /** `large`: touch-sized, as the tab bar. */
  size?: FieldSize | 'large';
  fullWidth?: boolean;
  /** No border, background or inner padding: the parent draws the capsule. */
  bare?: boolean;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

export function ToggleButtonGroup<T extends Value>({
  value, onChange, children, size = 'medium', fullWidth, bare, disabled = false, className, style, ...aria
}: ToggleButtonGroupProps<T>) {
  // The pill moves by whole button widths: --n buttons, --i the chosen one.
  const buttons = Children.toArray(children).filter(isValidElement<{ value?: Value }>);
  const i = buttons.findIndex((b) => b.props.value === value);
  const vars = { ...style, '--n': Math.max(buttons.length, 1), '--i': Math.max(i, 0) } as CSSProperties;
  return (
    <Group.Provider value={{ value, onChange: onChange as ((v: Value) => void) | undefined, disabled }}>
      <div
        role="group"
        className={cx(s.group, size === 'small' && s.small, size === 'large' && s.large, fullWidth && s.fullWidth, bare && s.bare, className)}
        style={vars}
        {...aria}
      >
        {i >= 0 && <span className={s.pill} aria-hidden="true" />}
        {children}
      </div>
    </Group.Provider>
  );
}

export function ToggleButton<T extends Value>({ value, children, disabled, href, 'aria-label': ariaLabel }: {
  value: T;
  children: ReactNode;
  disabled?: boolean;
  /** Render a link (navigation): aria-current marks the chosen one. */
  href?: string;
  'aria-label'?: string;
}) {
  const g = useContext(Group);
  const on = g?.value === value;
  if (href !== undefined) {
    return (
      <a href={href} className={cx(s.btn, on && s.on)} aria-current={on ? 'page' : undefined} aria-label={ariaLabel}
        onClick={() => { if (!on) g?.onChange?.(value); }}>
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={cx(s.btn, on && s.on)}
      aria-pressed={on}
      aria-label={ariaLabel}
      disabled={disabled || g?.disabled}
      onClick={() => { if (!on) g?.onChange?.(value); }}
    >
      {children}
    </button>
  );
}
