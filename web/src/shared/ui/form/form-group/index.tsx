// MUI FormControl(fieldset) + FormLabel(legend) + FormGroup in one: a
// labelled group of checkboxes/switches. className/style go to the items
// container, so a caller can lay the items out (grid, columns).

import type { CSSProperties, ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import type { FieldMargin } from '../form-logic';
import s from './form-group.module.css';

export interface FormGroupProps {
  label?: ReactNode;
  helperText?: ReactNode;
  error?: boolean;
  /** Items side by side (wrapping) instead of stacked. */
  row?: boolean;
  margin?: FieldMargin;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export function FormGroup({ label, helperText, error, row, margin = 'none', className, style, children }: FormGroupProps) {
  return (
    <fieldset className={cx(s.root, margin !== 'none' && s[margin])}>
      {label && <legend className={s.legend} data-error={error || undefined}>{label}</legend>}
      <div className={cx(s.items, row && s.row, className)} style={style}>{children}</div>
      {helperText && <p className={s.helper} data-error={error || undefined}>{helperText}</p>}
    </fieldset>
  );
}
