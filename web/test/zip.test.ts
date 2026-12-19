// ZIP of downloaded sessions (src/shared/lib/zip.ts, fflate underneath).

import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { zipStore } from '@/shared/lib/zip';

const enc = new TextEncoder();

describe('zipStore', () => {
  it('stores the files uncompressed, in order, with their dates', () => {
    const a = enc.encode('hello');
    const b = new Uint8Array(300).map((_, i) => i & 0xff);
    const zip = zipStore([
      { name: '000001.svy', data: a, date: new Date(2026, 11, 18, 14, 30, 10) },
      { name: '000002.svy', data: b },
    ]);

    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(['000001.svy', '000002.svy']);
    expect(files['000001.svy']).toEqual(a);
    expect(files['000002.svy']).toEqual(b);

    // First local header: method 0 (stored), DOS time/date 14:30:10, 2026-12-18.
    const v = new DataView(zip.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint16(8, true)).toBe(0);
    expect(v.getUint16(10, true)).toBe((14 << 11) | (30 << 5) | 5);
    expect(v.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 18);
  });
});
