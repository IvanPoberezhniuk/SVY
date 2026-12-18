import { useState } from 'react';

import { errMsg } from '@/shared/lib/errors';
import { Button, PasswordField, toast } from '@/shared/ui';
import { unlockStored } from '@/features/owner-key/owner-key';
import { useProgressLabel } from '@/features/owner-key/hooks/use-progress-label';

export function UnlockForm() {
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
