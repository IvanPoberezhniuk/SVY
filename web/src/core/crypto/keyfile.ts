// Owner key file (.svykey, docs/crypto.md). Mirrors tools/svy.py
// keyfile_create / keyfile_unlock. The private key never leaves the phone:
// only the public key is sent to the payload (POST /api/key).

import { gcm } from '@noble/ciphers/aes.js';
import { p256 } from '@noble/curves/nist.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { randomBytes } from '@noble/hashes/utils.js';
import * as z from 'zod/mini';

import { b64decode, b64encode, equal, toHex, utf8 } from './bytes';
import { keyId } from './session';

const KEYFILE_AAD = utf8.encode('SVY1 key');
export const SCRYPT = { N: 1 << 15, r: 8, p: 1 } as const;

const KeyFileSchema = z.object({
  svy: z.literal('key'),
  v: z.literal(1),
  kid: z.string(),
  pub: z.string(),
  kdf: z.object({ name: z.literal('scrypt'), N: z.number(), r: z.number(), p: z.number(), salt: z.string() }),
  nonce: z.string(),
  ct: z.string(),
});

export type KeyFile = z.infer<typeof KeyFileSchema>;

export interface OwnerKey {
  priv: Uint8Array;
  pub: Uint8Array;
  kid: string;
}

export function generateOwnerKey(): OwnerKey {
  const priv = p256.utils.randomSecretKey();
  const pub = p256.getPublicKey(priv, false);
  return { priv, pub, kid: toHex(keyId(pub)) };
}

export function ownerKeyFromPriv(priv: Uint8Array): OwnerKey {
  const pub = p256.getPublicKey(priv, false);
  return { priv, pub, kid: toHex(keyId(pub)) };
}

type Progress = (fraction: number) => void;

export async function createKeyFile(
  key: OwnerKey,
  passphrase: string,
  opts: { salt?: Uint8Array; nonce?: Uint8Array; onProgress?: Progress } = {},
): Promise<KeyFile> {
  if (passphrase.length < 8) throw new Error('passphrase must be at least 8 characters');
  const salt = opts.salt ?? randomBytes(16);
  const nonce = opts.nonce ?? randomBytes(12);
  const k = await scryptAsync(passphrase, salt, { ...SCRYPT, dkLen: 32, onProgress: opts.onProgress });
  const ct = gcm(k, nonce, KEYFILE_AAD).encrypt(key.priv);
  k.fill(0);
  return {
    svy: 'key',
    v: 1,
    kid: key.kid,
    pub: b64encode(key.pub),
    kdf: { name: 'scrypt', ...SCRYPT, salt: b64encode(salt) },
    nonce: b64encode(nonce),
    ct: b64encode(ct),
  };
}

export function parseKeyFile(text: string): KeyFile {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error('not an SVY key file (bad JSON)');
  }
  const r = KeyFileSchema.safeParse(doc);
  if (r.success) return r.data;
  // Only the KDF is off: a newer key file format, not a foreign file.
  const kdfOnly = r.error.issues.every((i) => i.path[0] === 'kdf' && i.path[1] === 'name');
  throw new Error(kdfOnly ? 'unsupported KDF' : 'not an SVY key file');
}

export async function unlockKeyFile(doc: KeyFile, passphrase: string, onProgress?: Progress): Promise<OwnerKey> {
  const { N, r, p, salt } = doc.kdf;
  // Refuse absurd work factors from a foreign file (phone RAM is 128*r*N bytes).
  if (N > 1 << 20 || r > 16 || p > 4) throw new Error('key file KDF parameters too large');
  const k = await scryptAsync(passphrase, b64decode(salt), { N, r, p, dkLen: 32, onProgress });
  let priv: Uint8Array;
  try {
    priv = gcm(k, b64decode(doc.nonce), KEYFILE_AAD).decrypt(b64decode(doc.ct));
  } catch {
    throw new Error('wrong passphrase or damaged key file');
  } finally {
    k.fill(0);
  }
  const key = ownerKeyFromPriv(priv);
  if (!equal(key.pub, b64decode(doc.pub))) {
    throw new Error('key file public key does not match its private key');
  }
  return key;
}

// The encrypted key file (never the raw key) may be kept in localStorage so
// the phone does not need the file each time; unlocking still needs the
// passphrase.
const STORE = 'svy.keyfile';

export function saveKeyFileLocal(doc: KeyFile): void {
  localStorage.setItem(STORE, JSON.stringify(doc));
}

export function loadKeyFileLocal(): KeyFile | null {
  const text = localStorage.getItem(STORE);
  if (text === null) return null;
  try {
    return parseKeyFile(text);
  } catch {
    return null;
  }
}

export function forgetKeyFileLocal(): void {
  localStorage.removeItem(STORE);
}
