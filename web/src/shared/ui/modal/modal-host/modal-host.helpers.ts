import { type TextFieldProps } from '@/shared/ui/form/text-field';

import { type PromptOptions } from '../modal';
import s from './modal-host.module.css';

export function promptField(req: PromptOptions, text: string, setText: (t: string) => void): Omit<TextFieldProps, 'type'> {
  return {
    className: s.input,
    fullWidth: true,
    placeholder: req.placeholder,
    'aria-label': req.inputLabel ?? req.placeholder ?? req.title,
    autoComplete: req.autoComplete ?? 'off',
    value: text,
    onChange: (e) => setText(e.target.value),
  };
}
