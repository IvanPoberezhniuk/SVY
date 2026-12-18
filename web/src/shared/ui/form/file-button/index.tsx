// A Button that opens the file picker (MUI's `<Button component="label">`
// + hidden input pattern). The input is cleared after each pick, so picking
// the same file again still fires onChange. `showFileName` prints the last
// pick next to the button. `iconOnly` gives the round icon-button look
// (give it an aria-label).

import { useState, type ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import { buttonClass, type ButtonLook } from '@/shared/ui/button-class';
import { tipFrom } from '@/shared/ui/tip';
import s from './file-button.module.css';

export interface FileButtonProps extends ButtonLook {
  onChange: (file: File | null) => void;
  /** Button text (and icon). */
  children: ReactNode;
  accept?: string;
  disabled?: boolean;
  showFileName?: boolean;
  className?: string;
  'aria-label'?: string;
  /** Native tooltip; an iconOnly FileButton defaults it to the aria-label. */
  title?: string;
}

export function FileButton({ onChange, children, accept, disabled, showFileName, variant, size, iconOnly, className, title, 'aria-label': ariaLabel }: FileButtonProps) {
  const [name, setName] = useState<string | null>(null);
  return (
    <span className={cx(s.root, className)}>
      <label className={buttonClass({ variant, size, iconOnly }, s.label)} aria-disabled={disabled || undefined}
        title={title ?? (iconOnly ? tipFrom(ariaLabel) : undefined)}>
        <input
          type="file"
          className={s.native}
          accept={accept}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            e.target.value = '';
            setName(file?.name ?? null);
            onChange(file);
          }}
        />
        {children}
      </label>
      {showFileName && <span className={s.name}>{name ?? 'no file chosen'}</span>}
    </span>
  );
}
