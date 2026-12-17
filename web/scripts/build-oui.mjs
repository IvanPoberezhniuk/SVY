// Builds public/oui.json ({"AABBCC": "Vendor"}) from the IEEE MA-L CSV
// (https://standards-oui.ieee.org/oui/oui.csv, downloaded by you):
//
//   node scripts/build-oui.mjs path/to/oui.csv [--max-bytes 120000]
//
// The full list (~38k entries) is ~1.3 MB, too big for the 400 KB UI budget,
// so vendor names are shortened and, if needed, the list is cut to the
// vendors with the most assignments (a proxy for how common they are).
// How big the shipped list should be is an open decision (svy-project-plan).

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const [, , src, flag, maxArg] = process.argv;
if (!src) {
  console.error('usage: node scripts/build-oui.mjs oui.csv [--max-bytes N]   (N = gzipped size limit)');
  process.exit(2);
}
const maxBytes = flag === '--max-bytes' ? Number(maxArg) : 120000;

function parseCsvLine(line) {
  const cells = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
  }
  cells.push(cur);
  return cells;
}

const short = (name) => name
  .replace(/[,.]?\s+(Co\.?,?\s*Ltd\.?|Corporation|Corp\.?|Inc\.?|Ltd\.?|LLC|GmbH|S\.?A\.?|AB|AG|B\.V\.|Limited|Technologies|Technology|Electronics|Communications?)\b.*$/i, '')
  .trim()
  .slice(0, 28);

const rows = readFileSync(src, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map(parseCsvLine);
const byVendor = new Map();
for (const [, assignment, org] of rows) {
  if (!assignment || assignment.length !== 6 || !org) continue;
  const v = short(org);
  if (!byVendor.has(v)) byVendor.set(v, []);
  byVendor.get(v).push(assignment.toUpperCase());
}
const vendors = [...byVendor.entries()].sort((a, b) => b[1].length - a[1].length);
let lo = 1;
let hi = vendors.length;
const build = (n) => Object.fromEntries(vendors.slice(0, n).flatMap(([v, ouis]) => ouis.map((o) => [o, v])));
while (lo < hi) {
  const mid = Math.ceil((lo + hi) / 2);
  if (gzipSync(JSON.stringify(build(mid)), { level: 9 }).length <= maxBytes) lo = mid; else hi = mid - 1;
}
const table = build(lo);
const json = JSON.stringify(table);
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/oui.json');
writeFileSync(out, json);
console.log(`${Object.keys(table).length} OUIs from ${lo}/${vendors.length} vendors, ` +
  `${json.length} B, ${gzipSync(json, { level: 9 }).length} B gzipped -> ${out}`);
