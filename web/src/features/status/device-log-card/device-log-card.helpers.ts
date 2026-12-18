import { type Tone } from '@/shared/ui';

import { LEVEL_TONE } from './device-log-card.constants';

export const lineTone = (line: string): Tone | undefined => (line[1] === ' ' ? LEVEL_TONE[line[0] ?? ''] : undefined);
