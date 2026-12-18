// The phone's key id with its state as chips: on the payload (or not, or
// unknown without USB) and locked or unlocked.

import { type ReactNode } from 'react';

import { type KeyInfo } from '@/core/api';
import { cx } from '@/shared/lib/cx';
import { Icon, toneClass, type Tone } from '@/shared/ui';

import s from '../../owner-key-card.module.css';

function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cx(s.chip, toneClass(tone))}>{children}</span>;
}

export function KeyStatus({ kid, device, unlocked }: {
  kid: string;
  /** null: not connected over USB, so unknown. */
  device: KeyInfo | null;
  unlocked: boolean;
}) {
  return (
    <div className={s.status}>
      <code className={s.kid} title="Key id">{kid}</code>
      {device === null
        ? <Chip tone="muted">payload: connect USB</Chip>
        : device.kid === kid
          ? <Chip tone="ok"><Icon name="check" className={s.chipIcon} />on payload</Chip>
          : <Chip tone="caution">{device.set ? `payload uses ${device.kid}` : 'payload has no key'}</Chip>}
      <Chip tone={unlocked ? 'ok' : 'muted'}>
        <Icon name="lock" className={s.chipIcon} />
        {unlocked ? 'unlocked' : 'locked'}
      </Chip>
    </div>
  );
}
