// MUI FormControlLabel: a Checkbox/Switch with its clickable label, at least
// one touch target tall. `variant="chip"` draws a bordered chip that lights
// up while its control is checked (channel pickers).

import type { CSSProperties, ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import s from './form-control-label.module.css';

export interface FormControlLabelProps {
  control: ReactNode;
  label: ReactNode;
  labelPlacement?: 'end' | 'start' | 'top';
  variant?: 'plain' | 'chip';
  className?: string;
  style?: CSSProperties;
}

export function FormControlLabel({ control, label, labelPlacement = 'end', variant = 'plain', className, style }: FormControlLabelProps) {
  return (
    <label className={cx(s.root, labelPlacement !== 'end' && s[labelPlacement], variant === 'chip' && s.chip, className)} style={style}>
      {control}
      <span className={s.label}>{label}</span>
    </label>
  );
}
