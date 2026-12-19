import { type CSSProperties } from 'react';

import { cx } from '@/shared/lib/cx';

import { Icon } from '../../../../icon';
import { toneClass } from '../../../../tone';
import { PILE_SHOWN } from '../../toaster.constants';
import { useToastTimer } from '../../hooks/use-toast-timer';
import s from './toast-item.module.css';

import { KINDS } from './toast-item.constants';
import { type ToastItemProps } from './toast-item.types';

export function ToastItem({ toast, depth, piled, paused, onDismiss }: ToastItemProps) {
  const { icon, tone, ms } = KINDS[toast.kind];
  useToastTimer({ ms, seq: toast.seq, paused: paused || toast.closing, onDone: () => onDismiss(toast.id) });
  return (
    <div
      className={cx(s.item, piled && s.piled, piled && depth > 0 && s.behind, piled && depth >= PILE_SHOWN && s.hidden, toast.closing && s.closing)}
      style={{ '--depth': depth } as CSSProperties}
    >
      <div role={toast.kind === 'error' ? 'alert' : 'status'} className={cx(s.pill, toneClass(tone))}>
        <Icon name={icon} />
        <span className={s.text}>{toast.text}</span>
      </div>
      <button
        type="button"
        className={s.close}
        aria-label="dismiss"
        title="Dismiss"
        // Blur first: a focused button removed from the page sends no
        // focusout, and the stack would stay held open.
        onClick={(e) => { e.currentTarget.blur(); onDismiss(toast.id); }}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
