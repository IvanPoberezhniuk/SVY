import { type CSSProperties, type ReactNode, type Ref } from 'react';

import { type FieldMargin, type FieldSize } from '../form-logic';

export type Value = string | number;

export interface SelectProps<T extends Value> {
  value: T;
  onChange: (value: T) => void;
  /** <MenuItem value=…> elements. */
  children: ReactNode;
  label?: ReactNode;
  helperText?: ReactNode;
  error?: boolean;
  disabled?: boolean;
  required?: boolean;
  fullWidth?: boolean;
  size?: FieldSize;
  margin?: FieldMargin;
  /** What the closed field shows; default: the chosen item's content. */
  renderValue?: (value: T) => ReactNode;
  /** Popup height (px) before it scrolls; default theme.size.menuMaxHeight.
   *  'none': as tall as its items, for a short fixed list. Either way it never
   *  grows past the room left on screen (it scrolls then). */
  menuMaxHeight?: number | 'none';
  /** Open the OS picker (plain <select>) instead of our list. */
  native?: boolean;
  id?: string;
  name?: string;
  className?: string;
  style?: CSSProperties;
  /** For a Select without a visible label. */
  'aria-label'?: string;
  ref?: Ref<HTMLElement>;
}
