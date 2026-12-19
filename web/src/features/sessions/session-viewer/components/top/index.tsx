import { cx } from '@/shared/lib/cx';
import { Button, Icon, Text, toneClass } from '@/shared/ui';

import s from '../../session-viewer.module.css';
import { type TopProps } from './top.types';

/** Header row: back | title + chip / meta (/ notice) | actions + close. Shared by the
 *  viewer and its pending state. */
export function Top({ title, onBack, chip, meta, actions, notice }: TopProps) {
  return (
    <header className={s.top}>
      <Button iconOnly aria-label="back to sessions" title="Back to sessions" onClick={onBack}><Icon name="arrowLeft" /></Button>
      <div className={s.heading}>
        <div className={s.titleRow}>
          <h2 className={s.title}>{title}</h2>
          {chip && <span className={cx(s.chip, toneClass(chip.tone))} title={chip.full}>{chip.label}</span>}
        </div>
        <div className={s.meta}>{meta}</div>
        {notice && <Text tone={notice.tone} className={s.notice}>{notice.text}</Text>}
      </div>
      <div className={s.actions}>
        {actions}
        {/* Same as Back: the ✕ a modal is expected to have, top right. */}
        <Button iconOnly aria-label="close session" title="Close" onClick={onBack}><Icon name="x" /></Button>
      </div>
    </header>
  );
}
