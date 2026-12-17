// CSS modules cannot read the breakpoints from theme.ts, so they write the
// numbers. This keeps every @media width on the MUI scale.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { breakpoints, media } from '@/theme/breakpoints';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const cssFiles = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((f) => f.endsWith('.css'))
  .map((f) => join(SRC, f));

const allowed = new Set<string>();
for (const k of Object.keys(breakpoints) as (keyof typeof breakpoints)[]) {
  if (breakpoints[k] === 0) continue;
  allowed.add(media.up(k));
  allowed.add(media.down(k));
}

describe('breakpoints', () => {
  it('match MUI defaults', () => {
    expect(breakpoints).toEqual({ xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 });
    expect(media.up('md')).toBe('(min-width: 900px)');
    expect(media.down('sm')).toBe('(max-width: 599.95px)');
  });

  it('CSS @media widths are on the scale', () => {
    expect(cssFiles.length).toBeGreaterThan(5);
    const bad: string[] = [];
    for (const f of cssFiles) {
      const css = readFileSync(f, 'utf-8');
      for (const m of css.matchAll(/@media([^{]*)\{/g)) {
        for (const w of m[1]!.matchAll(/\((?:min|max)-width:[^)]*\)/g)) {
          if (!allowed.has(w[0])) bad.push(`${f}: ${w[0]}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
