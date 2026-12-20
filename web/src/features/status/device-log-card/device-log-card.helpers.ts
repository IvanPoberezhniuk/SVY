import { type Tone } from '@/shared/ui';

import { LEVEL_TONE, LOG_LINE, STATUS_TEXT } from './device-log-card.constants';

export const lineTone = (line: string): Tone | undefined => (line[1] === ' ' ? LEVEL_TONE[line[0] ?? ''] : undefined);

/**
 * Pads log lines for display so they read as a table: the uptime in every
 * line, and each value of the periodic status line (log_status() in the
 * firmware's svy_app.c). Numbers align right, words left; a column is as wide as
 * its widest value in `lines`. Any other text is left as it is.
 */
export function alignLines(lines: readonly string[]): string[] {
  const widths: number[] = [];
  let uptimeWidth = 0;
  const parsed = lines.map((line) => {
    const m = LOG_LINE.exec(line);
    if (!m) return null;
    const [, level = '', uptime = '', text = ''] = m;
    uptimeWidth = Math.max(uptimeWidth, uptime.length);
    const cells = STATUS_TEXT.test(text) ? text.split(' ') : null;
    cells?.forEach((c, i) => { widths[i] = Math.max(widths[i] ?? 0, c.length); });
    return { level, uptime, text, cells };
  });
  const pad = (c: string, i: number): string => (/^\d/.test(c) ? c.padStart(widths[i] ?? 0) : c.padEnd(widths[i] ?? 0));
  return parsed.map((p, i) => (p
    ? `${p.level} (${p.uptime.padStart(uptimeWidth)}) ${p.cells ? p.cells.map(pad).join(' ').trimEnd() : p.text}`
    : lines[i] ?? ''));
}
