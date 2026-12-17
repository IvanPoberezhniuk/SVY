// Colour themes: stored choice parsing, every theme complete and readable on
// the dark background, status colours moved where the tint would hide them.

import { describe, expect, it } from 'vitest';

import { ACCENT_IDS, ACCENTS, parseAccent, rssiBands, theme, themeFor, type AccentId } from '@/theme';

/** WCAG relative luminance of #rrggbb. */
function lum(h: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('accent preference', () => {
  it('falls back to amber on missing or unknown values', () => {
    expect(parseAccent(null)).toBe('amber');
    expect(parseAccent('')).toBe('amber');
    expect(parseAccent('{"x":1}')).toBe('amber');
    expect(parseAccent('orange')).toBe('amber');
  });

  it('keeps every known id', () => {
    for (const id of ACCENT_IDS) expect(parseAccent(id)).toBe(id);
    expect(ACCENT_IDS).toEqual(['amber', 'blue', 'green', 'white', 'red', 'purple']);
  });
});

describe('colour themes', () => {
  it('amber is the base theme unchanged', () => {
    expect(themeFor('amber')).toEqual(theme);
  });

  it.each(ACCENT_IDS)('%s has every colour token and readable text', (id: AccentId) => {
    const t = themeFor(id);
    expect(Object.keys(t.colors).sort()).toEqual(Object.keys(theme.colors).sort());
    const bg = t.colors.bgBase;
    expect(contrast(t.colors.text, bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.colors.accent, bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.colors.textDim, bg)).toBeGreaterThanOrEqual(3);
    // Selected toggle / tab: bg-base text on the accent pill.
    expect(contrast(bg, t.colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(ACCENTS[id].swatch).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('moves a status colour the tint would hide', () => {
    expect(themeFor('green').colors.ok).not.toBe(theme.colors.ok);
    expect(themeFor('red').colors.err).not.toBe(theme.colors.err);
    expect(themeFor('red').map.compassIcon).not.toContain('ff2a2a');
  });

  it('rssi bands follow the given theme', () => {
    expect(rssiBands(themeFor('green'))[0]?.color).toBe(themeFor('green').colors.ok);
  });
});
