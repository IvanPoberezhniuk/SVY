// MUI "outlined" field shell shared by TextField and Select: a box with a
// notched border, a label that floats into the notch, optional adornments
// and helper text. The control itself (an <input> or the Select trigger)
// is the child and takes the `s.input` class.

import type { CSSProperties, MouseEventHandler, ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import type { FieldMargin, FieldSize } from '../form-logic';
import s from './input-frame.module.css';

export interface FrameProps {
  /** id of the control: the label's htmlFor. */
  id: string;
  labelId?: string;
  helperId?: string;
  label?: ReactNode;
  helperText?: ReactNode;
  required?: boolean;
  error?: boolean;
  disabled?: boolean;
  focused: boolean;
  shrink: boolean;
  size?: FieldSize;
  margin?: FieldMargin;
  fullWidth?: boolean;
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
  /** No inner padding: the child fills the box (Select trigger). */
  flush?: boolean;
  className?: string;
  style?: CSSProperties;
  onFrameClick?: MouseEventHandler<HTMLDivElement>;
  children: ReactNode;
}

export function InputFrame(p: FrameProps) {
  const req = p.required ? <span aria-hidden="true"> *</span> : null;
  return (
    <div
      className={cx(s.root, p.margin && p.margin !== 'none' && s[p.margin], p.fullWidth && s.fullWidth, p.className)}
      style={p.style}
    >
      <div
        className={cx(s.frame, p.size === 'small' && s.small, p.flush && s.flush)}
        data-focused={p.focused || undefined}
        data-error={p.error || undefined}
        data-disabled={p.disabled || undefined}
        data-shrink={p.shrink || undefined}
        data-label={p.label ? true : undefined}
        onClick={p.onFrameClick}
      >
        {p.label && (
          <label className={s.label} htmlFor={p.id} id={p.labelId}>
            {p.label}
            {req}
          </label>
        )}
        {p.startAdornment}
        {p.children}
        {p.endAdornment}
        <fieldset aria-hidden="true" className={s.outline}>
          <legend className={s.legend}>
            {p.label ? <span>{p.label}{req}</span> : <span className={s.noLabel}>&#8203;</span>}
          </legend>
        </fieldset>
      </div>
      {p.helperText && (
        <p id={p.helperId} className={s.helper} data-error={p.error || undefined}>
          {p.helperText}
        </p>
      )}
    </div>
  );
}

/** MUI InputAdornment: text or an icon at the start or end of a field. */
export function InputAdornment({ position, children }: { position: 'start' | 'end'; children: ReactNode }) {
  return <span className={cx(s.adornment, s[position])}>{children}</span>;
}
