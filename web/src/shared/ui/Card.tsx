import type { HTMLAttributes, ReactNode } from 'react';

import { cx } from '../lib/cx';
import s from './Card.module.css';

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
