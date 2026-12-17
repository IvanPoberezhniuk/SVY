import s from './tone.module.css';

/** Status colours shared by the HUD, lists and messages. */
export type Tone = 'ok' | 'warn' | 'caution' | 'err' | 'muted' | 'accent';

export const toneClass = (t: Tone | null | undefined): string | undefined => (t ? s[t] : undefined);
export const staleClass = s.stale;
