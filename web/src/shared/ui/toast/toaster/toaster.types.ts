import { type ToastItem } from '../toast';

export interface ToasterProps {
  /** The view has FABs at the bottom right: from md, stay left of them. */
  besideFabs?: boolean;
}

export interface ToastStackProps extends ToasterProps {
  /** Oldest first, never empty. */
  toasts: readonly ToastItem[];
}
