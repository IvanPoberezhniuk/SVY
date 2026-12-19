// A Status card that folds to its title row. Closed, a one-line summary
// stands beside the title, so the page still reads at a glance; open, the
// card's own actions take that place.

import { cx } from '@/shared/lib/cx';
import { Card, Icon } from '@/shared/ui';

import s from './fold-card.module.css';
import { type FoldCardProps } from './fold-card.types';

export function FoldCard({ title, fold, summary, actions, children }: FoldCardProps) {
  return (
    <Card
      // Closed: the page's fixed card heights (status.module.css) do not apply.
      data-folded={fold.open ? undefined : ''}
      title={(
        <button type="button" className={s.toggle} aria-expanded={fold.open} onClick={fold.onToggle}>
          <Icon name="chevronDown" className={cx(s.chevron, !fold.open && s.chevronClosed)} />
          <span className={s.title}>{title}</span>
          {!fold.open && summary !== undefined && <span className={s.summary}>{summary}</span>}
        </button>
      )}
      actions={fold.open ? actions : undefined}
    >
      {fold.open && children}
    </Card>
  );
}
