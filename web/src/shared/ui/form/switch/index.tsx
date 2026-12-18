// MUI Switch: an on/off setting that applies as a whole (a native checkbox
// with role="switch" under a drawn track). Pair with FormControlLabel.

import type { InputHTMLAttributes, Ref } from 'react';

import { cx } from '@/shared/lib/cx';
import s from './switch.module.css';

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'role'> {
  ref?: Ref<HTMLInputElement>;
}

export function Switch({ className, style, ...rest }: SwitchProps) {
  return (
    <span className={cx(s.root, className)} style={style}>
      <input {...rest} type="checkbox" role="switch" className={s.native} />
      <span className={s.track} aria-hidden="true">
        <span className={s.thumb} />
      </span>
    </span>
  );
}
