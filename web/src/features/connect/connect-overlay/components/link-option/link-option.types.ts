import { type ReactNode } from 'react';

import { type IconName } from '@/shared/ui';

import { type Focus, type LinkState } from '../../connect-overlay.types';

export interface OptionProps {
  icon: IconName;
  title: string;
  summary: string;
  have: string[];
  lack?: string[];
  steps?: ReactNode[];
  footer: string;
  /** Why this link cannot be used in this browser, or null. */
  off: string | null;
  state: LinkState;
  busyElsewhere: boolean;
  /** The card the user picked (accent border kept). */
  selected: boolean;
  focus: Focus;
  onClick: () => void;
}
