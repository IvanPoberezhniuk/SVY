import { useState } from 'react';

import { errMsg } from '@/shared/lib/errors';
import { Button, Col, FileButton, Icon, PasswordField, Row, Text, toast } from '@/shared/ui';
import { importKey } from '@/features/owner-key/owner-key';
import { useProgressLabel } from '@/features/owner-key/hooks/use-progress-label';

import s from '../../owner-key-card.module.css';

export function ImportForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pass, setPass] = useState('');
  const btn = useProgressLabel('Import');
  const run = async (): Promise<void> => {
    if (!file) return;
    try {
      const doc = await btn.run('unlocking', (p) => importKey(file, pass, p));
      toast(`key ${doc.kid} imported`);
      onDone();
    } catch (e) {
      toast(errMsg(e), 'err');
    }
  };
  return (
    <>
      <h3 className={s.panelTitle}>Import key file</h3>
      <Text as="p" tone="muted" className={s.lead}>A .svykey backup, or one made by svy.py. It replaces the key file on this phone.</Text>
      <Col>
        <FileButton accept=".svykey,application/json" aria-label="key file" onChange={setFile} showFileName>
          <Icon name="folder" />
          Choose key file
        </FileButton>
        <PasswordField label="Passphrase of that file" autoComplete="current-password"
          value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void run()} fullWidth />
      </Col>
      <Row>
        <Button variant="primary" disabled={btn.busy || !file} onClick={() => void run()}>{btn.label}</Button>
        <Button disabled={btn.busy} onClick={onCancel}>Cancel</Button>
      </Row>
    </>
  );
}
