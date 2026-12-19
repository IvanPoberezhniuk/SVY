// Small search box with a magnifier in front (and TextField's clear button):
//   <SearchField value={q} onChange={(e) => setQ(e.target.value)} aria-label="filter …" />

import { Icon } from '@/shared/ui/icon';
import { InputAdornment } from '../input-frame';
import { TextField, type TextFieldProps } from '../text-field';

export function SearchField(props: Omit<TextFieldProps, 'type' | 'startAdornment'>) {
  return (
    <TextField
      size="small"
      {...props}
      type="search"
      startAdornment={<InputAdornment position="start"><Icon name="search" /></InputAdornment>}
    />
  );
}
