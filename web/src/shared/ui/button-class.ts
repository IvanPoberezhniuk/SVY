import { cx } from '../lib/cx';
import s from './button/button.module.css';

export type ButtonVariant = 'default' | 'primary' | 'danger';
export type ButtonSize = 'md' | 'small' | 'big';

export interface ButtonLook {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Square button holding only an icon (give it an aria-label). */
  iconOnly?: boolean;
}

/** Class list of the Button look, for elements that must not be a <button>
 *  (FileButton's <label>). */
export function buttonClass({ variant = 'default', size = 'md', iconOnly }: ButtonLook, className?: string): string {
  return cx(s.btn, variant !== 'default' && s[variant], size !== 'md' && s[size], iconOnly && s.iconOnly, className);
}
