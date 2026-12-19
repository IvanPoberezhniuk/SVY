import { type Sky } from '@/core/gnss';
import { Count } from '@/shared/ui';

import { countTracked, countUsed } from '../../sky-card.helpers';

/** "used / received" beside the title. */
export function UsedCount({ sky }: { sky: Sky }) {
  const tracked = countTracked(sky);
  const used = countUsed(sky);
  return <Count title={`using ${used} of ${tracked} received satellites`}>{`${used} / ${tracked}`}</Count>;
}
