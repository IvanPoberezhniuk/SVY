import type { ReactNode } from 'react';

/** Open state of one Status card, owned by StatusView. */
export interface Fold {
  open: boolean;
  onToggle: () => void;
}

export interface FoldCardProps {
  title: string;
  fold: Fold;
  /** One short line beside the title while the card is closed. */
  summary?: ReactNode;
  /** Right of the title row while the card is open. */
  actions?: ReactNode;
  children?: ReactNode;
}
