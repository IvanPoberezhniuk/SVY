// MUI Checkbox: a real (invisible) checkbox over a drawn box, so forms,
// keyboard and screen readers behave as native. Pair with FormControlLabel.

import { useMergeRefs } from '@floating-ui/react';
import { useEffect, useRef, type InputHTMLAttributes, type Ref } from 'react';

import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon';
import s from './checkbox.module.css';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Neither on nor off (a partly selected group). */
  indeterminate?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Checkbox({ indeterminate = false, className, style, ref, ...rest }: CheckboxProps) {
  const input = useRef<HTMLInputElement>(null);
  const setRef = useMergeRefs([input, ref]);
  useEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <span className={cx(s.root, className)} style={style}>
      <input {...rest} ref={setRef} type="checkbox" className={s.native} />
      <span className={s.box} aria-hidden="true">
        <Icon name={indeterminate ? 'minus' : 'check'} className={s.mark} />
      </span>
    </span>
  );
}
