// Owner key card: state of the key on the payload and on this phone,
// unlock/lock, backup, upload the public key, generate, import.

import { useState } from 'react';

import { api, type KeyInfo } from '@/core/api';
import { forgetKeyFileLocal, loadKeyFileLocal, type KeyFile } from '@/core/crypto/keyfile';
import { setUnlockedKey } from '@/core/keys';
import { useLink, useOnLinkSettled, useUnlockedKey } from '@/store';
import { errMsg } from '@/shared/lib/errors';
import { Button, Card, Col, FileButton, Icon, KeyValue, PasswordField, Row, Text, toast, useConfirm } from '@/shared/ui';

import { downloadBackup, generateKey, importKey, unlockStored } from '../owner-key';
import { useProgressLabel } from '../hooks/use-progress-label';

export function OwnerKeyCard() {
  const key = useUnlockedKey();
  const { full } = useLink();
  const [device, setDevice] = useState<KeyInfo | null>(null);
  // Re-read localStorage whenever something here changes it.
  const [, setLocalRev] = useState(0);
  const local = loadKeyFileLocal();
  const bumpLocal = (): void => setLocalRev((n) => n + 1);
  const confirm = useConfirm();

  useOnLinkSettled(() => {
    if (!full) setDevice(null);
    else api.key().then(setDevice, () => undefined);
  });

  const upload = async (doc: KeyFile): Promise<void> => {
    if (device?.set && device.kid !== doc.kid && !(await confirm({
      title: 'Replace payload key',
      message: `Replace the payload key ${device.kid} with ${doc.kid}? The open session is closed; old sessions still need the old key.`,
      confirmLabel: 'Replace',
      tone: 'danger',
    }))) return;
    try {
      setDevice(await api.setKey(doc.pub));
      toast('payload key updated');
    } catch (e) {
      toast(errMsg(e), 'err');
    }
  };

  const forget = async (): Promise<void> => {
    if (!(await confirm({
      title: 'Forget key file',
      message: 'Remove the key file from this phone? Keep a backup, or sealed sessions cannot be read here.',
      confirmLabel: 'Forget',
      tone: 'danger',
    }))) return;
    forgetKeyFileLocal();
    setUnlockedKey(null);
    bumpLocal();
  };

  const mismatch = device?.set && local && device.kid !== local.kid;

  return (
    <Card title="Owner key">
      <Text as="p" tone="muted">
        Sessions are sealed to this key. The payload only holds the public half; the private key stays on this phone
        (encrypted with your passphrase) and in the backup file. Without it, recorded sessions cannot be read.
      </Text>
      <KeyValue
        items={[
          { k: 'Payload key', v: device === null ? '…' : device.set ? device.kid ?? '' : 'not set — recording is off', tone: device?.set ? null : 'caution' },
          { k: 'This phone', v: local ? local.kid : 'no key file' },
          { k: 'Unlocked', v: key ? `yes (${key.kid})` : 'no', tone: key ? 'ok' : 'muted' },
        ]}
      />
      {mismatch && (
        <Text as="p" tone="caution">
          The payload uses a different key than this phone. New sessions will not open here; upload this phone&apos;s key or import the matching key file.
        </Text>
      )}
      {local && (
        <Row>
          {key ? <Button onClick={() => setUnlockedKey(null)}>Lock</Button> : <UnlockForm />}
          <Button onClick={() => downloadBackup(local)}>Backup file</Button>
          <Button onClick={() => void upload(local)}>Use on payload</Button>
          <Button
            variant="danger"
            onClick={() => void forget()}
          >
            Forget
          </Button>
        </Row>
      )}
      <GenerateForm replacing={local !== null} onDone={(doc) => { bumpLocal(); void upload(doc); }} />
      <ImportForm onDone={bumpLocal} />
    </Card>
  );
}

function UnlockForm() {
  const [pass, setPass] = useState('');
  const btn = useProgressLabel('Unlock');
  const unlock = (): void => {
    btn.run('unlocking', (p) => unlockStored(pass, p)).then(() => toast('key unlocked'), (e) => toast(errMsg(e), 'err'));
  };
  return (
    <>
      <PasswordField label="Passphrase" autoComplete="current-password" size="small"
        value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && unlock()} />
      <Button disabled={btn.busy} onClick={unlock}>{btn.label}</Button>
    </>
  );
}

function GenerateForm({ replacing, onDone }: { replacing: boolean; onDone: (doc: KeyFile) => void }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const btn = useProgressLabel('Generate key');
  const confirm = useConfirm();
  const generate = async (): Promise<void> => {
    if (p1 !== p2) return toast('passphrases differ', 'err');
    if (replacing && !(await confirm({
      title: 'Replace key file',
      message: 'Replace the key file on this phone? Download a backup of the old one first if you still need its sessions.',
      confirmLabel: 'Replace',
      tone: 'danger',
    }))) return;
    try {
      const doc = await btn.run('deriving', (p) => generateKey(p1, p));
      toast('key generated; backup downloaded');
      onDone(doc);
    } catch (e) {
      toast(errMsg(e), 'err');
    }
  };
  return (
    <details>
      <summary>New key</summary>
      <Col>
        <PasswordField label="New passphrase" helperText="At least 8 characters." autoComplete="new-password" minLength={8}
          value={p1} onChange={(e) => setP1(e.target.value)} fullWidth />
        <PasswordField label="Repeat passphrase" autoComplete="new-password" minLength={8}
          value={p2} onChange={(e) => setP2(e.target.value)} fullWidth
          error={p2 !== '' && p1 !== p2} helperText={p2 !== '' && p1 !== p2 ? 'Passphrases differ.' : undefined} />
        <Button variant="primary" disabled={btn.busy} onClick={() => void generate()}>{btn.label}</Button>
      </Col>
    </details>
  );
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pass, setPass] = useState('');
  const btn = useProgressLabel('Import');
  const run = async (): Promise<void> => {
    if (!file) return toast('choose a .svykey file', 'err');
    try {
      const doc = await btn.run('unlocking', (p) => importKey(file, pass, p));
      toast(`key ${doc.kid} imported`);
      onDone();
    } catch (e) {
      toast(errMsg(e), 'err');
    }
  };
  return (
    <details>
      <summary>Import key file (.svykey)</summary>
      <Col>
        <FileButton accept=".svykey,application/json" aria-label="key file" onChange={setFile} showFileName>
          <Icon name="folder" />
          Choose key file
        </FileButton>
        <PasswordField label="Passphrase of that file" autoComplete="current-password"
          value={pass} onChange={(e) => setPass(e.target.value)} fullWidth />
        <Button disabled={btn.busy} onClick={() => void run()}>{btn.label}</Button>
      </Col>
    </details>
  );
}
