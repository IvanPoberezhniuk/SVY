// Key file parsing (src/core/crypto/keyfile.ts parseKeyFile): shape checks
// and the error a user sees for a wrong or newer file.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseKeyFile } from '@/core/crypto/keyfile';

const text = readFileSync(resolve(__dirname, '../../Tests/vectors/v1_owner.svykey'), 'utf8');
const doc = JSON.parse(text) as Record<string, unknown>;

describe('parseKeyFile', () => {
  it('reads the vector key file', () => {
    expect(parseKeyFile(text).kdf.name).toBe('scrypt');
  });

  it('rejects other files', () => {
    expect(() => parseKeyFile('{not json')).toThrow('bad JSON');
    expect(() => parseKeyFile('{"svy":"session"}')).toThrow('not an SVY key file');
    expect(() => parseKeyFile(JSON.stringify({ ...doc, ct: 1 }))).toThrow('not an SVY key file');
  });

  it('names an unknown KDF', () => {
    const kdf = { ...(doc.kdf as object), name: 'argon2id' };
    expect(() => parseKeyFile(JSON.stringify({ ...doc, kdf }))).toThrow('unsupported KDF');
  });
});
