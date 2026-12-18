import { type SessionInfo } from '@/core/api';

import { type Busy } from '../../sessions-view.types';

export interface BarProps {
  picked: SessionInfo[];
  busy: Busy | null;
  onDownload: () => void;
  onDelete: () => void;
  onCancel: () => void;
  onClear: () => void;
}
