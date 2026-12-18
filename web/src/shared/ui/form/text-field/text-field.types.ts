import { type InputHTMLAttributes } from 'react';

export type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'className' | 'style'>;
