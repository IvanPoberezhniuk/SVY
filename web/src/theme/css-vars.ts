// Turns the theme object into CSS custom properties on :root, so CSS modules
// use var(--color-text-dim), var(--space-4), var(--z-drawer), ...

import { currentTheme } from './current';
import { theme, type Theme } from './theme';

const PREFIX: Record<keyof Theme, string> = {
  colors: 'color',
  font: 'font',
  fontSize: 'fs',
  space: 'space',
  radius: 'radius',
  size: 'size',
  zIndex: 'z',
  map: 'map',
  report: 'report',
  motion: 'motion',
  opacity: 'opacity',
};

const kebab = (s: string): string => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

export function themeToCssVars(t: Theme = theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const group of Object.keys(t) as (keyof Theme)[]) {
    for (const [k, v] of Object.entries(t[group])) out[`--${PREFIX[group]}-${kebab(k)}`] = String(v);
  }
  return out;
}

/** Called before the first render, so there is no unstyled flash, and again
 *  on every colour theme change (main.tsx). */
export function applyTheme(root: HTMLElement = document.documentElement, t: Theme = currentTheme()): void {
  for (const [k, v] of Object.entries(themeToCssVars(t))) root.style.setProperty(k, v);
  root.style.colorScheme = 'dark';
}
