import { type Tone } from '@/shared/ui';

export const satTone = (n: number): Tone => (n === 0 ? 'err' : n < 4 ? 'warn' : n < 6 ? 'caution' : 'ok');
