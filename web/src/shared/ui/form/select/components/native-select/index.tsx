import { useState, type Ref } from 'react';

import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon';

import { collectOptions, shouldShrink, textOf } from '@/shared/ui/form/form-logic';
import { InputFrame } from '@/shared/ui/form/input-frame';
import f from '@/shared/ui/form/input-frame/input-frame.module.css';
import s from '../../select.module.css';
import { type SelectProps, type Value } from '../../select.types';
import { useIds } from '../../hooks/use-ids';

export function NativeSelect<T extends Value>({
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
