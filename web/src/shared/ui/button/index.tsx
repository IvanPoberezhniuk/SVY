import type { ButtonHTMLAttributes } from 'react';

import { buttonClass, type ButtonLook } from '../button-class';
import { tipFrom } from '../tip';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonLook {}

/** An iconOnly Button without a `title` gets its aria-label as the native tooltip. */
export function Button({ variant, size, iconOnly, className, type = 'button', title, ...rest }: Props) {
  const tip = title ?? (iconOnly && !rest['aria-hidden'] ? tipFrom(rest['aria-label']) : undefined);
  return <button type={type} className={buttonClass({ variant, size, iconOnly }, className)} title={tip} {...rest} />;
}
