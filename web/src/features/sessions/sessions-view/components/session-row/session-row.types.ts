import { type SessionInfo } from '@/core/api';
import { type GateAnchor } from '@/features/owner-key';

export interface RowProps {
  info: SessionInfo;
  localKid: string | null;
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
  onView: (anchor: GateAnchor) => void;
  /** % of this file received; undefined when it is not being fetched. */
  progress: number | undefined;
  onDownload: () => void;
  onCancelDownload: () => void;
  onDelete: () => void;
}
