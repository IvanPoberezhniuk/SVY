// Owner key actions shared by the key card and the session viewer. The
// private key is generated and kept on the phone (or imported from a .svykey
// made by tools/svy.py); only the public key is sent to the payload
// (docs/crypto.md, CLAUDE.md rule 2).

import {
  createKeyFile, generateOwnerKey, loadKeyFileLocal, parseKeyFile, saveKeyFileLocal, unlockKeyFile, type KeyFile,
} from '@/core/crypto/keyfile';
import { setUnlockedKey } from '@/core/keys';
import { download } from '@/shared/lib/download';

export type Progress = (fraction: number) => void;

/** Unlocks the key file stored on this phone into memory. */
export async function unlockStored(passphrase: string, onProgress?: Progress): Promise<void> {
  const doc = loadKeyFileLocal();
  if (doc === null) throw new Error('no key file on this phone; import or generate one');
  setUnlockedKey(await unlockKeyFile(doc, passphrase, onProgress));
}

export function downloadBackup(doc: KeyFile): void {
  download(`svy-owner-${doc.kid}.svykey`, JSON.stringify(doc, null, 1), 'application/json');
}

/** New key pair, sealed with the passphrase, saved here and downloaded as a backup. */
export async function generateKey(passphrase: string, onProgress: Progress): Promise<KeyFile> {
  const k = generateOwnerKey();
  const doc = await createKeyFile(k, passphrase, { onProgress });
  saveKeyFileLocal(doc);
  setUnlockedKey(k);
  downloadBackup(doc);
  return doc;
}

export async function importKey(file: File, passphrase: string, onProgress: Progress): Promise<KeyFile> {
  const doc = parseKeyFile(await file.text());
  const k = await unlockKeyFile(doc, passphrase, onProgress);
  saveKeyFileLocal(doc);
  setUnlockedKey(k);
  return doc;
}
