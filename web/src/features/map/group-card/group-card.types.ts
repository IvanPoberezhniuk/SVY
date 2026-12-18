import type { ApRow } from '@/core/survey/aggregate';

export interface Props {
  aps: ApRow[];
  onPick: (bssid: string) => void;
  onClose: () => void;
}
