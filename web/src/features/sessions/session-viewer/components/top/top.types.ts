import { type ReactNode } from 'react';

import { type Tone } from '@/shared/ui';

export interface TopProps {
  title: string;
  onBack: () => void;
  /** State chip after the title: tone, short label, full sentence (tooltip). */
  chip?: { tone: Tone; label: string; full: string };
  /** The dim line under the title. */
  meta: ReactNode;
  /** Right end of the row (Download). */
  actions?: ReactNode;
  /** A toned line under the meta, for states that need the full sentence. */
  notice?: { tone: Tone; text: string };
}
