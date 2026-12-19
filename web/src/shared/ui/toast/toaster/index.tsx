import { cx } from '@/shared/lib/cx';
import { useToastState } from '../toast';
import s from './toaster.module.css';

export function Toaster() {
  const t = useToastState();
  return (
    <div role="status" className={cx(s.toast, t.visible && s.show, t.kind === 'err' && s.err)}>
      {t.text}
    </div>
  );
}
