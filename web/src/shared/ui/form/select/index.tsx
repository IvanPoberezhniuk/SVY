// MUI Select (outlined) with our own listbox popup:
//   <Select label="Mode" value={mode} onChange={setMode}>
//     <MenuItem value="passive">passive</MenuItem>
//   </Select>
// The popup is positioned by Floating UI (flips above near the bottom edge,
// as wide as the field, never taller than the room left), keyboard: arrows,
// Home/End, typeahead, Enter/Space picks, Escape/Tab/outside press closes.
// `native` keeps the same field but opens the OS picker.

import { type ReactNode } from 'react';

import { type SelectProps, type Value } from './select.types';
import { NativeSelect } from './components/native-select';
import { ListboxSelect } from './components/listbox-select';
export { type SelectProps } from './select.types';

export function Select<T extends Value>(props: SelectProps<T>) {
  return props.native ? <NativeSelect {...props} /> : <ListboxSelect {...props} />;
}

/** One option of a Select. Rendered by the Select, not on its own. */
export function MenuItem<T extends Value>(_props: { value: T; disabled?: boolean; children?: ReactNode }) {
  return null;
}
