// Colour themes: the tint of the text, accent and map controls. Amber is the
// default look (theme.ts as it is); the others override only the tokens that
// carry the tint. Where a tint would hide a status colour, that status moves:
// Green theme `ok` -> cyan, Red theme `err` -> magenta and its compass north
// -> white. Pure: no DOM, covered by vitest.

import { theme, type Theme } from './theme';

export type AccentId = 'amber' | 'blue' | 'green' | 'white' | 'red' | 'purple';

type Colors = Theme['colors'];

export interface Accent {
  label: string;
  /** Colour of its picker swatch. */
  swatch: string;
  colors: Partial<Colors>;
  map: Partial<Pick<Theme['map'], 'ctrlIconFilter' | 'compassIcon'>>;
}

const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: readonly number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** `a` moved towards white by `t` (0..1). */
const lighten = (a: string, t: number): string => toHex(hex(a).map((v) => v + (255 - v) * t));
const alpha = (a: string, t: number): string => `rgba(${hex(a).join(', ')}, ${t})`;

/** Stock MapLibre compass needle: `north` half, `south` half. */
const compass = (north: string, south: string): string =>
  `url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='29' height='29' viewBox='0 0 29 29'%3E` +
  `%3Cpath fill='%23${north.slice(1)}' d='m10.5 14 4-8 4 8z'/%3E%3Cpath fill='%23${south.slice(1)}' d='m10.5 16 4 8 4-8z'/%3E%3C/svg%3E")`;

/** The tint tokens of one theme from its four base colours. Glass text is
 *  `text` lightened (it must read on the grey glass over a light map). */
function tint(text: string, textDim: string, textMuted: string, accent: string): Partial<Colors> {
  return {
    text, textDim, textMuted, accent,
    textDimGlass: lighten(text, 0.45),
    textMutedGlass: lighten(text, 0.2),
    selection: alpha(accent, 0.15),
    strike: alpha(textMuted, 0.5),
  };
}

/** MapLibre's dark icons: inverted to white, then sepia + hue-rotate to the tint. */
const iconFilter = (hueDeg: number, sat = 3): string => `invert(1) sepia(1) saturate(${sat}) hue-rotate(${hueDeg}deg)`;
const NORTH = '#ff2a2a';

export const ACCENTS: Readonly<Record<AccentId, Accent>> = {
  amber: { label: 'Amber', swatch: theme.colors.accent, colors: {}, map: {} },
  blue: {
    label: 'Blue', swatch: '#3fa9ff',
    colors: tint('#7cc4ff', '#4a8fc8', '#36678f', '#3fa9ff'),
    map: { ctrlIconFilter: iconFilter(170, 4), compassIcon: compass(NORTH, '#1f3a52') },
  },
  green: {
    label: 'Green', swatch: '#33ff66',
    colors: { ...tint('#7dff9a', '#4cbf66', '#378a4a', '#33ff66'), ok: '#3fd4d4' },
    map: { ctrlIconFilter: iconFilter(95, 4), compassIcon: compass(NORTH, '#1f4d2a') },
  },
  white: {
    label: 'White', swatch: '#ffffff',
    colors: tint('#e8e8e8', '#a8a8a8', '#7a7a7a', '#ffffff'),
    map: { ctrlIconFilter: 'invert(0.92)', compassIcon: compass(NORTH, '#4a4a4a') },
  },
  red: {
    label: 'Red', swatch: '#ff3b30',
    colors: { ...tint('#ff7a6e', '#c4483e', '#8f3830', '#ff3b30'), err: '#ff4fd8' },
    map: { ctrlIconFilter: iconFilter(-40, 4), compassIcon: compass('#ffffff', '#4d1f1b') },
  },
  purple: {
    label: 'Purple', swatch: '#b36bff',
    colors: tint('#d49cff', '#9a66c8', '#6f4a91', '#b36bff'),
    map: { ctrlIconFilter: iconFilter(-110, 4), compassIcon: compass(NORTH, '#3a2652') },
  },
};

export const ACCENT_IDS = Object.keys(ACCENTS) as AccentId[];
export const DEFAULT_ACCENT: AccentId = 'amber';

/** The full theme for one colour theme: `theme` with its overrides. */
export function themeFor(id: AccentId): Theme {
  const a = ACCENTS[id];
  return { ...theme, colors: { ...theme.colors, ...a.colors }, map: { ...theme.map, ...a.map } };
}
