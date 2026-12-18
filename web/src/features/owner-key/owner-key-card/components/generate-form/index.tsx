import { useState } from 'react';

import { type KeyFile } from '@/core/crypto/keyfile';
import { errMsg } from '@/shared/lib/errors';
import { Button, Col, PasswordField, toast, useConfirm } from '@/shared/ui';
import { generateKey } from '@/features/owner-key/owner-key';
import { useProgressLabel } from '@/features/owner-key/hooks/use-progress-label';

export function GenerateForm({ replacing, onDone }: { replacing: boolean; onDone: (doc: KeyFile) => void }) {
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
