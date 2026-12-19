import type { ComponentPropsWithoutRef } from 'react';

import { cx } from '@/shared/lib/cx';
import { Text } from '../text';
import s from './count.module.css';

/** A counter beside a title or a filter ("14 / 20"): one look everywhere. */
export function Count({ className, ...rest }: ComponentPropsWithoutRef<'span'>) {
  return <Text tone="muted" className={cx(s.count, className)} {...rest} />;
}
