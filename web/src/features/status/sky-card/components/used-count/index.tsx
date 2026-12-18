import { type Sky } from '@/core/gnss';
import { Text } from '@/shared/ui';
import s from '@/features/status/sky.module.css';

import { countTracked, countUsed, skyHintTone } from '../../sky-card.helpers';

/** "used/received" beside the title. */
export function UsedCount({ sky }: { sky: Sky }) {
  const tracked = countTracked(sky);
  const used = countUsed(sky);
  return (
    <Text tone={skyHintTone(tracked, used)} className={s.count} title={`using ${used} of ${tracked} received satellites`}>
      {used}/{tracked}
    </Text>
  );
}
