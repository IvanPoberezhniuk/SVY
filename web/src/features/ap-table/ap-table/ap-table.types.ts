import type { ApRow } from '@/core/survey/aggregate';

export interface Props {
  rows: ApRow[];
  selected: string | null;
  onPick: (bssid: string) => void;
  /** Row double-clicked (after its two clicks picked it): zoom the map in on it. */
  onZoom?: (bssid: string) => void;
  /** Throttle re-renders for live data (ms). */
  throttleMs?: number;
  /** Cap the scroll area at half the screen (when not inside a drawer). */
  bounded?: boolean;
  className?: string;
  /** Report the "shown / total" label to the parent, which then renders it
   *  (the live drawer puts it in its header); the table then leaves it out. */
  onCount?: (label: string) => void;
}

export type SortKey = 'ssid' | 'sessions' | 'bssid' | 'ch' | 'auth' | 'rssi' | 'n' | 'last' | 'pos';
