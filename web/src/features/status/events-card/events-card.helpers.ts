import { CHANGE } from './events-card.constants';

/**
 * Pads "name from -> to" events for display so every arrow is in the same
 * column: the gap goes between the name and the old value. Any other text is
 * left as it is.
 */
export function alignArrows(texts: readonly string[]): string[] {
  let before = 0;
  const parsed = texts.map((text) => {
    const m = CHANGE.exec(text);
    if (!m) return null;
    const [, name = '', from = '', to = ''] = m;
    before = Math.max(before, name.length + 1 + from.length);
    return { name, from, to };
  });
  return parsed.map((p, i) => (p
    ? `${p.name}${p.from.padStart(before - p.name.length)} -> ${p.to}`
    : texts[i] ?? ''));
}
