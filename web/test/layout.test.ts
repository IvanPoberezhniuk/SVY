// Source layout (docs/code-style.md, Web): kebab-case file and folder names;
// a component lives in <name>/index.tsx, so no other .tsx file exists
// (src/main.tsx, the entry, aside).

import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function walk(dir: string, out: { path: string; dir: boolean }[] = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out.push({ path: p, dir: e.isDirectory() });
    if (e.isDirectory()) walk(p, out);
  }
  return out;
}

const entries = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'test'))]
  .map((e) => ({ ...e, rel: relative(ROOT, e.path).split('\\').join('/') }));

describe('source layout', () => {
  it('uses kebab-case names (dot-separated parts)', () => {
    const bad = entries.filter((e) => {
      const name = e.rel.slice(e.rel.lastIndexOf('/') + 1);
      return !name.split('.').every((part) => KEBAB.test(part));
    });
    expect(bad.map((e) => e.rel)).toEqual([]);
  });

  it('keeps components in <name>/index.tsx', () => {
    const bad = entries.filter((e) => !e.dir && e.rel.endsWith('.tsx') && !e.rel.endsWith('/index.tsx') && e.rel !== 'src/main.tsx');
    expect(bad.map((e) => e.rel)).toEqual([]);
  });
});
