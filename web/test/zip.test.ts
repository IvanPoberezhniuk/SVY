// Store-only ZIP writer (src/shared/lib/zip.ts).

import { describe, expect, it } from 'vitest';

import { crc32, zipStore } from '@/shared/lib/zip';

const enc = new TextEncoder();

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('zipStore', () => {
  it('writes local headers, a central directory and the end record', () => {
    const a = enc.encode('hello');
    const b = new Uint8Array(300).map((_, i) => i & 0xff);
    const zip = zipStore([
      { name: '000001.svy', data: a, date: new Date(2026, 11, 18, 14, 30, 10) },
      { name: '000002.svy', data: b },
    ]);
    const v = new DataView(zip.buffer);
    const dec = new TextDecoder();

    const end = zip.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    const cdSize = v.getUint32(end + 12, true);
    const cdOff = v.getUint32(end + 16, true);
    expect(cdOff + cdSize).toBe(end);

    // Walk the central directory and read each file back through its local header.
    let p = cdOff;
    const out: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < 2; i++) {
      expect(v.getUint32(p, true)).toBe(0x02014b50);
      const crc = v.getUint32(p + 16, true);
      const size = v.getUint32(p + 24, true);
      const nameLen = v.getUint16(p + 28, true);
      const local = v.getUint32(p + 42, true);
      expect(v.getUint32(local, true)).toBe(0x04034b50);
      expect(v.getUint16(local + 8, true)).toBe(0); // stored
      const lName = v.getUint16(local + 26, true);
      const start = local + 30 + lName;
      const data = zip.slice(start, start + size);
      expect(crc32(data)).toBe(crc);
      out.push({ name: dec.decode(zip.slice(p + 46, p + 46 + nameLen)), data });
      p += 46 + nameLen;
    }
    expect(out.map((f) => f.name)).toEqual(['000001.svy', '000002.svy']);
    expect(out[0]!.data).toEqual(a);
    expect(out[1]!.data).toEqual(b);

    // DOS time/date of the first entry: 14:30:10, 2026-12-18.
    expect(v.getUint16(10, true)).toBe((14 << 11) | (30 << 5) | 5);
    expect(v.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 18);
  });
});
