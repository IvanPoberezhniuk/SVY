import type { HTMLAttributes, ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import s from './card.module.css';
import { Skeleton } from '../skeleton';

interface Props extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  /** Shown at the right of the title row. */
  actions?: ReactNode;
}

export function Card({ title, actions, className, children, ...rest }: Props) {
  return (
    <section className={cx(s.card, className)} {...rest}>
      {title !== undefined && (
        <div className={s.head}>
          <h2>{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Stands in for a whole Card while its data loads: same margin and corners,
 *  at the height the card is expected to have. `height` in px, or a className
 *  that sets `--card-h` (per breakpoint if the card's height depends on it). */
export function CardSkeleton({ height, className }: { height?: number | string; className?: string }) {
  return <Skeleton height={height} className={cx(s.card, s.skeleton, className)} />;
}

/** A row of controls that wraps on narrow screens. */
export function Row({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.row, className)} {...rest} />;
}

/** Controls stacked vertically. */
export function Col({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.col, className)} {...rest} />;
}

/** Title + sub-lines stacked tightly. */
export function Stack({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.stack, className)} {...rest} />;
}
