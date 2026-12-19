import { useRef, type CSSProperties } from 'react';

import { useChrome } from '@/shared/hooks/use-chrome';
import { cx } from '@/shared/lib/cx';

import { toast } from '../../../toast';
import { useEngaged } from '../../hooks/use-engaged';
import { PILE_OVER } from '../../toaster.constants';
import { toastInsets } from '../../toaster.helpers';
import { type ToastStackProps } from '../../toaster.types';
import { ToastItem } from '../toast-item';
import s from './toast-stack.module.css';

export function ToastStack({ toasts, besideFabs = false }: ToastStackProps) {
  const ref = useRef<HTMLDivElement>(null);
  const engaged = useEngaged(ref);
  const piled = toasts.length > PILE_OVER && !engaged;
  // The islands are measured again on every resize, which re-renders this.
  const { top, right, bottom } = toastInsets(useChrome(), document.documentElement.clientWidth, besideFabs);
  const insets = { '--toast-top': `${top}px`, '--toast-right': `${right}px`, '--toast-bottom': `${bottom}px` } as CSSProperties;

  return (
    <div ref={ref} className={cx(s.stack, piled && s.pile, engaged && s.engaged)} style={insets}>
      {/* Newest first; the CSS direction puts it nearest the window edge. */}
      {[...toasts].reverse().map((t, depth) => (
        <ToastItem key={t.id} toast={t} depth={depth} piled={piled} paused={engaged} onDismiss={toast.dismiss} />
      ))}
    </div>
  );
}
