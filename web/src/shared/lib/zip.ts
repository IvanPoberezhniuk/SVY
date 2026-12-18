// Store-only ZIP writer (no compression): enough to bundle several files
// into one download. Sealed .svy files are ciphertext, so deflate would not
// shrink them anyway. No ZIP64: each file and the whole archive stay under
// 4 GiB (the payload's flash is 16 MB).

export interface ZipEntry {
  name: string;
  data: Uint8Array<ArrayBuffer>;
  /** Modification time; default now. */
  date?: Date;
}

let crcTable: Uint32Array | null = null;

/** CRC-32 (IEEE 802.3, reflected 0xEDB88320), as ZIP uses. */
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of data) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** MS-DOS time and date words (local time, 2 s resolution, 1980..2107). */
function dosTime(d: Date): [number, number] {
  const year = Math.min(Math.max(d.getFullYear(), 1980), 2107);
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [time, date];
}

const LOCAL = 30;
const CENTRAL = 46;
const END = 22;
const UTF8_FLAG = 0x0800;

/** The archive bytes for `entries`, in order. */
export function zipStore(entries: ZipEntry[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const items = entries.map((e) => ({
    name: enc.encode(e.name),
    data: e.data,
    crc: crc32(e.data),
    dos: dosTime(e.date ?? new Date()),
  }));
  const localSize = items.reduce((n, it) => n + LOCAL + it.name.length + it.data.length, 0);
  const centralSize = items.reduce((n, it) => n + CENTRAL + it.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + END);
  const v = new DataView(out.buffer);

  let p = 0;
  const offsets: number[] = [];
  for (const it of items) {
    offsets.push(p);
    v.setUint32(p, 0x04034b50, true);
    v.setUint16(p + 4, 10, true);            // version needed: 1.0 (stored)
    v.setUint16(p + 6, UTF8_FLAG, true);
    v.setUint16(p + 8, 0, true);             // method: stored
    v.setUint16(p + 10, it.dos[0], true);
    v.setUint16(p + 12, it.dos[1], true);
    v.setUint32(p + 14, it.crc, true);
    v.setUint32(p + 18, it.data.length, true);
    v.setUint32(p + 22, it.data.length, true);
    v.setUint16(p + 26, it.name.length, true);
    v.setUint16(p + 28, 0, true);            // extra length
    out.set(it.name, p + LOCAL);
    out.set(it.data, p + LOCAL + it.name.length);
    p += LOCAL + it.name.length + it.data.length;
  }

  const centralStart = p;
  items.forEach((it, i) => {
    v.setUint32(p, 0x02014b50, true);
    v.setUint16(p + 4, 20, true);            // made by: 2.0, MS-DOS
    v.setUint16(p + 6, 10, true);
    v.setUint16(p + 8, UTF8_FLAG, true);
    v.setUint16(p + 10, 0, true);
    v.setUint16(p + 12, it.dos[0], true);
    v.setUint16(p + 14, it.dos[1], true);
    v.setUint32(p + 16, it.crc, true);
    v.setUint32(p + 20, it.data.length, true);
    v.setUint32(p + 24, it.data.length, true);
    v.setUint16(p + 28, it.name.length, true);
    // 30 extra, 32 comment, 34 disk, 36 internal attrs, 38 external attrs: 0
    v.setUint32(p + 42, offsets[i]!, true);
    out.set(it.name, p + CENTRAL);
    p += CENTRAL + it.name.length;
  });

  v.setUint32(p, 0x06054b50, true);
  v.setUint16(p + 8, items.length, true);
  v.setUint16(p + 10, items.length, true);
  v.setUint32(p + 12, p - centralStart, true);
  v.setUint32(p + 16, centralStart, true);
  return out;
}
