// MUI ToggleButtonGroup (exclusive): a capsule of equal buttons, the chosen
// one on an accent pill that slides to the button you pick (as the tab bar's
// selected tab). Always one value: a press on the chosen button keeps it.
//   <ToggleButtonGroup value={view} onChange={setView} aria-label="View">
//     <ToggleButton value="2d">2D</ToggleButton>
//   </ToggleButtonGroup>

import { Children, createContext, isValidElement, useContext, type CSSProperties, type ReactNode } from 'react';

import { cx } from '../../lib/cx';
import type { FieldSize } from './formLogic';
import s from './ToggleButtonGroup.module.css';

type Value = string | number;

const Group = createContext<{ value: Value; onChange: (v: Value) => void; disabled: boolean } | null>(null);

export interface ToggleButtonGroupProps<T extends Value> {
  value: T;
  onChange: (value: T) => void;
  children: ReactNode;
  size?: FieldSize;
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

export function ToggleButtonGroup<T extends Value>({
  value, onChange, children, size = 'medium', fullWidth, disabled = false, className, ...aria
}: ToggleButtonGroupProps<T>) {
  // The pill moves by whole button widths: --n buttons, --i the chosen one.
  const buttons = Children.toArray(children).filter(isValidElement<{ value?: Value }>);
  const i = buttons.findIndex((b) => b.props.value === value);
  const vars = { '--n': Math.max(buttons.length, 1), '--i': Math.max(i, 0) } as CSSProperties;
  return (
    <Group.Provider value={{ value, onChange: onChange as (v: Value) => void, disabled }}>
      <div role="group" className={cx(s.group, size === 'small' && s.small, fullWidth && s.fullWidth, className)} style={vars} {...aria}>
        {i >= 0 && <span className={s.pill} aria-hidden="true" />}
        {children}
      </div>
    </Group.Provider>
  );
}

export function ToggleButton<T extends Value>({ value, children, disabled, 'aria-label': ariaLabel }: {
  value: T;
  children: ReactNode;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const g = useContext(Group);
  const on = g?.value === value;
  return (
    <button
      type="button"
      className={cx(s.btn, on && s.on)}
      aria-pressed={on}
      aria-label={ariaLabel}
      disabled={disabled || g?.disabled}
      onClick={() => { if (!on) g?.onChange(value); }}
    >
      {children}
    </button>
  );
}
