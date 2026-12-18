// MUI TextField (outlined): floating label, helper text, error, adornments.
// Input props (type, value, onChange, placeholder, autoComplete, min, ...)
// go to the <input>; className/style go to the root. type="search" gets a
// clear button instead of the browser's own.

import { useMergeRefs } from '@floating-ui/react';
import { useId, useRef, useState, type AnimationEvent, type CSSProperties, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';

import { cx } from '../../lib/cx';
import { Icon } from '../Icon';
import { isFilled, shouldShrink, type FieldMargin, type FieldSize } from './formLogic';
import { InputFrame } from './InputFrame';
import s from './InputFrame.module.css';

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'className' | 'style'>;

export interface TextFieldProps extends NativeInputProps {
  label?: ReactNode;
  helperText?: ReactNode;
  error?: boolean;
  fullWidth?: boolean;
  size?: FieldSize;
  margin?: FieldMargin;
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
  /** Root element class and style. */
  className?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLInputElement>;
  slotProps?: {
    /** Class of the <input> itself. */
    input?: { className?: string };
    /** Force the label up (true) or down (false). */
    inputLabel?: { shrink?: boolean };
  };
}

/** Sets the value as typing would, so React's onChange runs (search clear). */
function setNativeValue(el: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function TextField({
  label, helperText, error, fullWidth, size = 'medium', margin = 'none', startAdornment, endAdornment,
  className, style, ref, slotProps, id: idProp, type = 'text', value, defaultValue, disabled, required,
  onChange, onFocus, onBlur, onAnimationStart, 'aria-describedby': describedBy, ...rest
}: TextFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const helperId = helperText ? `${id}-helper` : undefined;
  const input = useRef<HTMLInputElement>(null);
  const setRef = useMergeRefs([input, ref]);
  const [focused, setFocused] = useState(false);
  const [typed, setTyped] = useState(() => isFilled(defaultValue));
  const [autofilled, setAutofilled] = useState(false);

  const filled = (value !== undefined ? isFilled(value) : typed) || autofilled;
  const shrink = shouldShrink({ focused, filled, startAdornment: !!startAdornment, shrink: slotProps?.inputLabel?.shrink });

  const clearButton = type === 'search' && filled && !disabled && (
    <button
      type="button"
      className={s.adornButton}
      aria-label="clear"
      title="Clear"
      // Keep focus in the input.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => {
        if (!input.current) return;
        setNativeValue(input.current, '');
        input.current.focus();
      }}
    >
      <Icon name="x" />
    </button>
  );

  return (
    <InputFrame
      id={id}
      helperId={helperId}
      label={label}
      helperText={helperText}
      required={required}
      error={error}
      disabled={disabled}
      focused={focused}
      shrink={shrink}
      size={size}
      margin={margin}
      fullWidth={fullWidth}
      startAdornment={startAdornment}
      endAdornment={(clearButton || endAdornment) && <>{clearButton}{endAdornment}</>}
      className={className}
      style={style}
      onFrameClick={(e) => { if (e.target === e.currentTarget) input.current?.focus(); }}
    >
      <input
        {...rest}
        ref={setRef}
        id={id}
        type={type}
        value={value}
        defaultValue={defaultValue}
        disabled={disabled}
        required={required}
        aria-invalid={error || undefined}
        aria-describedby={cx(helperId, describedBy) || undefined}
        className={cx(s.input, slotProps?.input?.className)}
        onChange={(e) => {
          if (value === undefined) setTyped(e.target.value !== '');
          setAutofilled(false);
          onChange?.(e);
        }}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        onAnimationStart={(e: AnimationEvent<HTMLInputElement>) => {
          // global.css keyframes: the browser autofilled (or cleared) the field.
          if (e.animationName === 'svy-autofill-start') setAutofilled(true);
          else if (e.animationName === 'svy-autofill-cancel') setAutofilled(false);
          onAnimationStart?.(e);
        }}
      />
    </InputFrame>
  );
}
