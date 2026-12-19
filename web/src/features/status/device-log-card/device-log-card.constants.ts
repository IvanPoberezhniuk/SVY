import { type Tone } from '@/shared/ui';

export const LEVEL_TONE: Record<string, Tone> = { E: 'err', W: 'warn', D: 'muted', V: 'muted' };

/** ESP-IDF log line: level, uptime in ms, the rest ("tag: text"). */
export const LOG_LINE = /^([EWIDV]) \((\d+)\) (.*)$/;

/** The firmware's status line, every 10 s; always the same words in the same order. */
export const STATUS_TEXT = /^main: gps \S+ sats /;
