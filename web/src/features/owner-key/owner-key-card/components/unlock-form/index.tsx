import { useState } from 'react';

import { Button, PasswordField, useToast } from '@/shared/ui';
import { unlockStored } from '@/features/owner-key/owner-key';
import { useProgressLabel } from '@/features/owner-key/hooks/use-progress-label';

export function UnlockForm() {
  const [pass, setPass] = useState('');
  const toast = useToast();
  const btn = useProgressLabel('Unlock');
  const unlock = (): void => {
    btn.run('unlocking', (p) => unlockStored(pass, p)).then(() => toast.success('key unlocked'), (e) => toast.error(e));
  };
  return (
    <>
      <PasswordField label="Passphrase" autoComplete="current-password"
        value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && unlock()} />
      <Button disabled={btn.busy} onClick={unlock}>{btn.label}</Button>
    </>
  );
}
