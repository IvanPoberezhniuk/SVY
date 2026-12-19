import { type Tone } from '@/shared/ui';

export const satTone = (n: number): Tone => (n === 0 ? 'err' : n < 4 ? 'warn' : n < 6 ? 'caution' : 'ok');

/** `HH:MM:SS` of the GPS's ISO UTC ("2026-12-18T22:15:14Z"); the string as is otherwise. */
export const utcClock = (utc: string): string => /T(\d\d:\d\d:\d\d)/.exec(utc)?.[1] ?? utc;
