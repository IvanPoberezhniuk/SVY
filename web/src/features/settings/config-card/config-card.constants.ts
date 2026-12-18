import { type CSSProperties } from 'react';

export const CHANNELS = Array.from({ length: 13 }, (_, i) => i + 1);
/** Channels fill two columns top to bottom: 1-7 left, 8-13 right (any count). */
export const CHAN_GRID = { '--chan-rows': Math.ceil(CHANNELS.length / 2) } as CSSProperties;
