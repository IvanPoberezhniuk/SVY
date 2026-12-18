import { useState } from 'react';

import { errMsg } from '@/shared/lib/errors';
import { Button, Col, FileButton, Icon, PasswordField, toast } from '@/shared/ui';
import { importKey } from '@/features/owner-key/owner-key';
import { useProgressLabel } from '@/features/owner-key/hooks/use-progress-label';

export function ImportForm({ onDone }: { onDone: () => void }) {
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
