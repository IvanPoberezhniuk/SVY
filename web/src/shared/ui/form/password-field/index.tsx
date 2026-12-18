// TextField for passphrases with a show/hide button. The value is only ever
// in the caller's state; nothing here stores or logs it.

import { useState } from 'react';

import { Icon } from '@/shared/ui/icon';
import s from '../input-frame/input-frame.module.css';
import { TextField, type TextFieldProps } from '../text-field';

export function PasswordField({ endAdornment, ...rest }: Omit<TextFieldProps, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...rest}
      type={shown ? 'text' : 'password'}
      // No spellcheck/autocorrect while the passphrase is shown in clear.
      spellCheck={false}
      autoCapitalize="off"
      endAdornment={
        <>
          <button
            type="button"
            className={s.adornButton}
            aria-label={shown ? 'hide passphrase' : 'show passphrase'}
            title={shown ? 'Hide passphrase' : 'Show passphrase'}
            aria-pressed={shown}
            disabled={rest.disabled}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => setShown((v) => !v)}
          >
            <Icon name={shown ? 'eyeOff' : 'eye'} />
          </button>
          {endAdornment}
        </>
      }
    />
  );
}
