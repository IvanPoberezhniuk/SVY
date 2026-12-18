import { useState } from 'react';

import { type KeyFile } from '@/core/crypto/keyfile';
import { errMsg } from '@/shared/lib/errors';
import { Button, Col, PasswordField, Row, Text, toast, useConfirm } from '@/shared/ui';
import { generateKey } from '@/features/owner-key/owner-key';
import { useProgressLabel } from '@/features/owner-key/hooks/use-progress-label';

import s from '../../owner-key-card.module.css';

const MIN_LEN = 8;

export function GenerateForm({ replacing, onDone, onCancel }: {
  replacing: boolean;
  onDone: (doc: KeyFile) => void;
  onCancel: () => void;
}) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const btn = useProgressLabel('Create key');
  const confirm = useConfirm();
  const differ = p2 !== '' && p1 !== p2;
  const ready = p1.length >= MIN_LEN && p1 === p2;
  const generate = async (): Promise<void> => {
    if (!ready) return;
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
    <>
      <h3 className={s.panelTitle}>{replacing ? 'Create a new key' : 'Create your key'}</h3>
      <Text as="p" tone="muted" className={s.lead}>
        The passphrase encrypts the private key on this phone and in the backup file, which downloads right away.
        {replacing && ' Sessions sealed to the old key still need the old key.'}
      </Text>
      <Col>
        <PasswordField label="Passphrase" helperText={`At least ${MIN_LEN} characters.`} autoComplete="new-password" minLength={MIN_LEN}
          value={p1} onChange={(e) => setP1(e.target.value)} fullWidth />
        <PasswordField label="Repeat passphrase" autoComplete="new-password" minLength={MIN_LEN}
          value={p2} onChange={(e) => setP2(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void generate()} fullWidth
          error={differ} helperText={differ ? 'Passphrases differ.' : undefined} />
      </Col>
      <Row>
        <Button variant="primary" disabled={btn.busy || !ready} onClick={() => void generate()}>{btn.label}</Button>
        <Button disabled={btn.busy} onClick={onCancel}>Cancel</Button>
      </Row>
    </>
  );
}
