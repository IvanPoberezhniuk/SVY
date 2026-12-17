import type { ButtonHTMLAttributes } from 'react';

import { buttonClass, type ButtonLook } from './buttonClass';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonLook {}

export function Button({ variant, size, iconOnly, className, type = 'button', ...rest }: Props) {
  return <button type={type} className={buttonClass({ variant, size, iconOnly }, className)} {...rest} />;
}
