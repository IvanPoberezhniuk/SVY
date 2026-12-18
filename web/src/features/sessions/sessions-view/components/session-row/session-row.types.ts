import { type SessionInfo } from '@/core/api';
import { type GateAnchor } from '@/features/owner-key';

export interface RowProps {
  info: SessionInfo;
  localKid: string | null;
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
  onView: (anchor: GateAnchor) => void;
  /** Resolves when the file is saved (or the error shown). */
  onDownload: () => Promise<void>;
  onDelete: () => void;
}
