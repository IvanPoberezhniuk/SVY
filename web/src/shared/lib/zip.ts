// Bundle several files into one download: a ZIP without compression (fflate).
// Sealed .svy files are ciphertext, so deflate would not shrink them anyway.

import { zipSync, type Zippable } from 'fflate';

export interface ZipEntry {
  name: string;
  data: Uint8Array<ArrayBuffer>;
  /** Modification time; default now. */
  date?: Date;
}

/** The archive bytes for `entries`, in order (stored, level 0). */
export function zipStore(entries: ZipEntry[]): Uint8Array<ArrayBuffer> {
  const files: Zippable = {};
  for (const e of entries) files[e.name] = [e.data, { level: 0, mtime: e.date ?? new Date() }];
  return zipSync(files) as Uint8Array<ArrayBuffer>;
}
