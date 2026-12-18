import type { ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import s from './key-value.module.css';
import { toneClass, type Tone } from '../tone';

export interface KvItem {
  k: string;
  v: ReactNode;
  tone?: Tone | null;
}

/** Definition list in two columns (label: value). */
export function KeyValue({ items, wrap = 'anywhere' }: { items: KvItem[]; wrap?: 'anywhere' | 'normal' }) {
  return (
    <dl className={cx(s.kv, wrap === 'normal' && s.normal)}>
      {items.map(({ k, v, tone }) => [
        <dt key={`${k}-k`}>{k}</dt>,
        <dd key={`${k}-v`} className={toneClass(tone)}>{v}</dd>,
      ])}
    </dl>
  );
}
