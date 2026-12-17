import { useSyncExternalStore } from 'react';

import { cx } from '../../lib/cx';
import { onToast, toastState } from './toast';
import s from './Toaster.module.css';

export function Toaster() {
  const t = useSyncExternalStore(onToast, toastState);
  return (
    <div role="status" className={cx(s.toast, t.visible && s.show, t.kind === 'err' && s.err)}>
      {t.text}
    </div>
  );
}
