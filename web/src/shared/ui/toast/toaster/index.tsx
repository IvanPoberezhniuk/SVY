import { useSyncExternalStore } from 'react';

import { cx } from '@/shared/lib/cx';
import { onToast, toastState } from '../toast';
import s from './toaster.module.css';

export function Toaster() {
  const t = useSyncExternalStore(onToast, toastState);
  return (
    <div role="status" className={cx(s.toast, t.visible && s.show, t.kind === 'err' && s.err)}>
      {t.text}
    </div>
  );
}
