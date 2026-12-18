import { type SessionInfo } from '@/core/api';
import { type GateAnchor } from '@/features/owner-key';

export interface RowProps {
  info: SessionInfo;
  localKid: string | null;
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
  onView: (anchor: GateAnchor) => void;
  onDownload: () => void;
  onDelete: () => void;
}
