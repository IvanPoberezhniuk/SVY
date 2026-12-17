// .svy session reader (docs/session-format.md). Mirrors tools/svy.py
// open_session: same states, same checks, same order.
//
// P-256 ECDH, HKDF-SHA256 and AES-256-GCM come from the bundled noble libs.
// They are tested against Tests/vectors; the code was written when the UI was
// served over plain http, where WebCrypto is unavailable.

import { gcm } from '@noble/ciphers/aes.js';
import { p256 } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

import { concat, equal, toHex, u32le, utf8 } from './bytes';
import { decodeRecord, MalformedRecordError, RECORD_SIZE, type SvyRecord } from './record';

export const MAGIC = 'SVY1';
export const VERSION = 1;
export const HEADER_LEN = 112;
export const PUB_LEN = 65;
export const SALT_LEN = 16;
export const KID_LEN = 8;
export const TAG_LEN = 16;
export const CHUNK_RECORDS = 51;
export const CHUNK_MAX = CHUNK_RECORDS * RECORD_SIZE;
export const FLAG_FINAL = 0x01;
const INFO_PREFIX = utf8.encode('SVY1 session');

export type SessionState = 'closed' | 'open' | 'truncated' | 'auth_failed' | 'malformed';

export interface SessionHeader {
  sessionId: number;
  createdUnix: number;
  ephPub: Uint8Array;
  salt: Uint8Array;
  keyId: Uint8Array;
  raw: Uint8Array;
}

export interface Session {
  header: SessionHeader;
  records: SvyRecord[];
  chunks: number;
  state: SessionState;
  detail: string;
}

export class NotSessionError extends Error {}
export class WrongKeyError extends Error {}

export function keyId(pub: Uint8Array): Uint8Array {
  return sha256(pub).slice(0, KID_LEN);
}

export function parseHeader(data: Uint8Array): SessionHeader {
  if (data.length < HEADER_LEN) throw new NotSessionError('file shorter than the header');
  const v = new DataView(data.buffer, data.byteOffset, HEADER_LEN);
  const magic = String.fromCharCode(data[0]!, data[1]!, data[2]!, data[3]!);
  if (
    magic !== MAGIC ||
    v.getUint16(4, true) !== VERSION ||
    v.getUint16(6, true) !== HEADER_LEN ||
    v.getUint8(105) !== RECORD_SIZE
  ) {
    throw new NotSessionError('not an SVY v1 session file');
  }
  return {
    sessionId: v.getUint32(8, true),
    createdUnix: v.getUint32(12, true),
    ephPub: data.slice(16, 81),
    salt: data.slice(81, 97),
    keyId: data.slice(97, 105),
    raw: data.slice(0, HEADER_LEN),
  };
}

export function sessionKey(
  ownerPriv: Uint8Array,
  ephPub: Uint8Array,
  ownerPub: Uint8Array,
  salt: Uint8Array,
): Uint8Array {
  // Compressed shared point is 0x02/0x03 || X; the KDF input is X only.
  const z = p256.getSharedSecret(ownerPriv, ephPub, true).slice(1);
  return hkdf(sha256, z, salt, concat(INFO_PREFIX, ephPub, ownerPub), 32);
}

export function nonceFor(index: number): Uint8Array {
  const n = new Uint8Array(12);
  const v = new DataView(n.buffer);
  v.setUint32(4, index >>> 0, true);
  v.setUint32(8, Math.floor(index / 0x100000000), true);
  return n;
}

export function aadFor(header: Uint8Array, index: number, frame: number): Uint8Array {
  return concat(header, u32le(index), u32le(frame));
}

/** Decrypts a session file with the owner's private key (32-byte scalar). */
export function openSession(data: Uint8Array, ownerPriv: Uint8Array): Session {
  const header = parseHeader(data);
  const ownerPub = p256.getPublicKey(ownerPriv, false);
  const ownKid = keyId(ownerPub);
  if (!equal(header.keyId, ownKid)) {
    throw new WrongKeyError(
      `wrong key: file is sealed to key id ${toHex(header.keyId)}, this key is ${toHex(ownKid)}`,
    );
  }
  const key = sessionKey(ownerPriv, header.ephPub, ownerPub, header.salt);
  const s: Session = { header, records: [], chunks: 0, state: 'open', detail: '' };
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = HEADER_LEN;
  let index = 0;
  try {
    while (pos < data.length) {
      if (data.length - pos < 4 + TAG_LEN) {
        s.state = 'truncated';
        s.detail = `${data.length - pos} trailing bytes`;
        return s;
      }
      const frame = dv.getUint32(pos, true);
      const length = frame & 0xffffff;
      if (length > CHUNK_MAX || length % RECORD_SIZE !== 0) {
        s.state = 'malformed';
        s.detail = `chunk ${index} length ${length}`;
        return s;
      }
      const end = pos + 4 + length + TAG_LEN;
      if (end > data.length) {
        s.state = 'truncated';
        s.detail = `chunk ${index} cut short`;
        return s;
      }
      let pt: Uint8Array;
      try {
        pt = gcm(key, nonceFor(index), aadFor(header.raw, index, frame)).decrypt(data.subarray(pos + 4, end));
      } catch {
        s.state = 'auth_failed';
        s.detail = `chunk ${index}`;
        return s;
      }
      try {
        for (let off = 0; off < pt.length; off += RECORD_SIZE) s.records.push(decodeRecord(pt, off));
      } catch (e) {
        if (!(e instanceof MalformedRecordError)) throw e;
        s.state = 'malformed';
        s.detail = `chunk ${index}: ${e.message}`;
        return s;
      } finally {
        pt.fill(0);
      }
      s.chunks += 1;
      index += 1;
      pos = end;
      if (((frame >>> 24) & FLAG_FINAL) !== 0) {
        s.state = 'closed';
        if (pos !== data.length) s.detail = `${data.length - pos} bytes after FINAL ignored`;
        return s;
      }
    }
    s.state = 'open';
    return s;
  } finally {
    key.fill(0);
  }
}
