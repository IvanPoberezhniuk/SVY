import type { ComponentPropsWithoutRef, ElementType } from 'react';

import { cx } from '@/shared/lib/cx';
import { toneClass, type Tone } from '../tone';

type Props<E extends ElementType> = { as?: E; tone?: Tone | null } & Omit<ComponentPropsWithoutRef<E>, 'as'>;

/** Text in a status colour: <Text tone="muted">…</Text>, <Text as="p" tone="err" role="alert">. */
export function Text<E extends ElementType = 'span'>({ as, tone, className, ...rest }: Props<E>) {
  const Tag: ElementType = as ?? 'span';
  return <Tag className={cx(toneClass(tone), className)} {...rest} />;
}
