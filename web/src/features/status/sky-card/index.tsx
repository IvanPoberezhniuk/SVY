// Satellites the GPS module reports (GSV: in view + signal, GSA: used in the
// fix), as a sky plot, per-constellation counts and a signal table.

import { useLink } from '@/store';
import { Card, CardSkeleton, Text } from '@/shared/ui';
import s from '../sky.module.css';
import { useSky } from '../hooks/use-sky';

import { UsedCount } from './components/used-count';
import { SkyBody } from './components/sky-body';

export function SkyCard({ active }: { active: boolean }) {
  const st = useSky(active);
  const { link } = useLink();
  const waiting = st.kind === 'loading' || (st.kind === 'usb_only' && link === 'connecting');
  // Height depends on the layout (list below or beside the plot): see .cardSkeleton.
  if (waiting) return <CardSkeleton className={s.cardSkeleton} />;
  return (
    <Card title="Satellites" actions={st.kind === 'ok' && st.sky.seen ? <UsedCount sky={st.sky} /> : undefined}>
      {st.kind === 'usb_only' && <Text as="p" tone="muted">The satellite list comes over USB only.</Text>}
      {st.kind === 'unsupported' && (
        <Text as="p" tone="caution">This firmware does not report satellites (no /api/gps/sky). Flash the current firmware.</Text>
      )}
      {st.kind === 'error' && <Text as="p" tone="err">{st.message}</Text>}
      {st.kind === 'ok' && <SkyBody sky={st.sky} />}
    </Card>
  );
}
