// Rules shared by the form components, kept free of DOM so vitest (node)
// covers them: when the floating label shrinks, what counts as "filled",
// and how Select reads its <MenuItem> children.

import { Children, isValidElement, type ReactNode } from 'react';

export type FieldSize = 'small' | 'medium';
/** MUI FormControl margin: none, dense (4/8 px) or normal (16/8 px). */
export type FieldMargin = 'none' | 'dense' | 'normal';

/** MUI `isFilled`: anything but null/undefined, '' or an empty array. */
export function isFilled(value: unknown): boolean {
  return value != null && value !== '' && !(Array.isArray(value) && value.length === 0);
}

/** The label sits on the border (shrunk) while the field is focused, holds a
 *  value, or starts with an adornment; `shrink` forces it either way. */
export function shouldShrink(s: { focused: boolean; filled: boolean; startAdornment: boolean; shrink?: boolean }): boolean {
  return s.shrink ?? (s.focused || s.filled || s.startAdornment);
}

export interface SelectOption<T> {
  value: T;
  label: ReactNode;
  disabled: boolean;
}

/** Options of a Select: every direct child element with a `value` prop
 *  (<MenuItem value=…>). Other children are ignored. */
export function collectOptions<T>(children: ReactNode): SelectOption<T>[] {
  const out: SelectOption<T>[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement<{ value?: T; disabled?: boolean; children?: ReactNode }>(c) || c.props.value === undefined) return;
    out.push({ value: c.props.value, label: c.props.children, disabled: !!c.props.disabled });
  });
  return out;
}

/** Plain text of a node (typeahead and the native <option> text). */
export function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}
