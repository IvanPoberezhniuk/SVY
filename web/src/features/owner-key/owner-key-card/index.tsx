// Owner key card: the key on this phone at a glance (id, on the payload or
// not, locked or not), the one action its state calls for, and the rare ones
// (backup, new key, import, forget) in the Manage menu.

import { useState } from 'react';

import { api, type KeyInfo } from '@/core/api';
import { forgetKeyFileLocal, loadKeyFileLocal, type KeyFile } from '@/core/crypto/keyfile';
import { setUnlockedKey } from '@/core/keys';
import { useLink, useOnLinkSettled, useUnlockedKey } from '@/store';
import { Button, Card, MenuButton, Row, Spinner, Text, useConfirm, useToast, type MenuAction } from '@/shared/ui';

import { downloadBackup } from '../owner-key';

import { type Panel } from './owner-key-card.types';
import s from './owner-key-card.module.css';
import { GenerateForm } from './components/generate-form';
import { ImportForm } from './components/import-form';
import { KeyStatus } from './components/key-status';
import { UnlockForm } from './components/unlock-form';

export function OwnerKeyCard() {
  const key = useUnlockedKey();
  const { full } = useLink();
  const [device, setDevice] = useState<KeyInfo | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  // Re-read localStorage whenever something here changes it.
  const [, setLocalRev] = useState(0);
  const local = loadKeyFileLocal();
  const bumpLocal = (): void => setLocalRev((n) => n + 1);
  const confirm = useConfirm();
  const toast = useToast();
  const [uploading, setUploading] = useState(false);

  useOnLinkSettled(() => {
    if (!full) setDevice(null);
    else api.key().then(setDevice, () => undefined);
  });

  const upload = async (doc: KeyFile): Promise<void> => {
    if (device?.set && device.kid !== doc.kid && !(await confirm({
      title: 'Replace payload key',
      message: `Replace the payload key ${device.kid} with ${doc.kid}? The open session is stopped; old sessions still need the old key.`,
      confirmLabel: 'Replace',
      tone: 'danger',
    }))) return;
    setUploading(true);
    try {
      setDevice(await api.setKey(doc.pub));
      toast.success('payload key updated');
    } catch (e) {
      toast.error(e);
    } finally {
      setUploading(false);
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
    toast.success('key removed from this phone');
  };

  const lock = (): void => {
    setUnlockedKey(null);
    toast.info('key locked');
  };

  const backup = (doc: KeyFile): void => {
    downloadBackup(doc);
    toast.success('backup download started');
  };

  const close = (): void => setPanel('none');
  // Only when the payload's key is known (USB) and is not this one.
  const canUpload = local !== null && full && device !== null && device.kid !== local.kid;

  const menu: MenuAction[] = local === null ? [] : [
    { key: 'backup', label: 'Download backup', hint: '.svykey, sealed with your passphrase', onSelect: () => backup(local) },
    { key: 'new', label: 'Create new key…', hint: 'Replaces the key on this phone', onSelect: () => setPanel('generate') },
    { key: 'import', label: 'Import key file…', hint: 'A .svykey backup or one from svy.py', onSelect: () => setPanel('import') },
    { key: 'forget', label: 'Forget on this phone', hint: 'Sessions stay sealed; keep a backup', onSelect: () => void forget() },
  ];

  return (
    <Card
      title="Owner key"
      actions={menu.length > 0 && panel === 'none' && <MenuButton label="Manage" look={{ size: 'small' }} items={menu} />}
    >
      {panel === 'generate' && (
        <GenerateForm replacing={local !== null} onCancel={close} onDone={(doc) => { close(); bumpLocal(); void upload(doc); }} />
      )}
      {panel === 'import' && <ImportForm onCancel={close} onDone={() => { close(); bumpLocal(); }} />}

      {panel === 'none' && local === null && (
        <>
          <Text as="p" tone="muted">
            Recorded sessions are sealed to your owner key. The payload holds only its public half; the private key stays
            on this phone, encrypted with your passphrase, and in a backup file. Without it, sessions cannot be read.
          </Text>
          {device?.set && <Text as="p" tone="caution">{`The payload uses key ${device.kid}. Import that key file to read its sessions.`}</Text>}
          <Row>
            <Button variant="primary" onClick={() => setPanel('generate')}>Create key</Button>
            <Button onClick={() => setPanel('import')}>Import key file</Button>
          </Row>
        </>
      )}

      {panel === 'none' && local !== null && (
        <>
          <Text as="p" tone="muted" className={s.lead}>Sessions are sealed to this key; its private half never leaves this phone.</Text>
          <KeyStatus kid={local.kid} device={full ? device : null} unlocked={key !== null} />
          {canUpload && (
            <Text as="p" tone="caution" className={s.lead}>
              {device.set
                ? 'The payload uses a different key, so its new sessions will not open here.'
                : 'The payload has no key, so recording is off.'}
            </Text>
          )}
          <div className={s.actions}>
            {key ? <Button onClick={lock}>Lock</Button> : <UnlockForm />}
            {canUpload && (
              <Button variant="primary" disabled={uploading} aria-busy={uploading} onClick={() => void upload(local)}>
                {uploading ? <><Spinner />Uploading…</> : 'Use on payload'}
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
