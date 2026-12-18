// Owner key card: state of the key on the payload and on this phone,
// unlock/lock, backup, upload the public key, generate, import.

import { useState } from 'react';

import { api, type KeyInfo } from '@/core/api';
import { forgetKeyFileLocal, loadKeyFileLocal, type KeyFile } from '@/core/crypto/keyfile';
import { setUnlockedKey } from '@/core/keys';
import { useLink, useOnLinkSettled, useUnlockedKey } from '@/store';
import { errMsg } from '@/shared/lib/errors';
import { Button, Card, KeyValue, Row, Text, toast, useConfirm } from '@/shared/ui';

import { downloadBackup } from '../owner-key';

import { UnlockForm } from './components/unlock-form';
import { GenerateForm } from './components/generate-form';
import { ImportForm } from './components/import-form';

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
