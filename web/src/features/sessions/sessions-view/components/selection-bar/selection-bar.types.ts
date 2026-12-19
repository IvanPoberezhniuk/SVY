import { type SessionInfo } from '@/core/api';

import { type Busy } from '../../sessions-view.types';

export interface BarProps {
  picked: SessionInfo[];
  busy: Busy | null;
  /** Decrypt the selection and show it as one survey. */
  onMerge: (anchor: HTMLElement) => void;
  onDownload: () => void;
  onDelete: () => void;
  onCancel: () => void;
  onClear: () => void;
}
