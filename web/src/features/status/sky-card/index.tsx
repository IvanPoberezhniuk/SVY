// Satellites the GPS module reports (GSV: in view + signal, GSA: used in the
// fix), as a sky plot, per-constellation counts and a signal table. StatusView
// polls the list (the GPS card uses its fix mode too).

import type { ReactNode } from 'react';

import { useLink } from '@/store';
import { CardSkeleton, Count, Text } from '@/shared/ui';
import { cnoTone } from '../sky-style';
import s from '../sky.module.css';
import { FoldCard } from '../fold-card';
import { type Fold } from '../fold-card/fold-card.types';
import { type SkyState } from '../hooks/use-sky';

import { UsedCount } from './components/used-count';
import { SkyBody } from './components/sky-body';
import { countTracked, countUsed } from './sky-card.helpers';

export function SkyCard({ st, fold }: { st: SkyState; fold: Fold }) {
  const { link } = useLink();
  const waiting = st.kind === 'loading' || (st.kind === 'usb_only' && link === 'connecting');
  // Height depends on the layout (list below or beside the plot): see .cardSkeleton.
  if (waiting) return <CardSkeleton className={fold.open ? s.cardSkeleton : undefined} />;
  const sky = st.kind === 'ok' && st.sky.seen ? st.sky : null;
  let summary: ReactNode = st.kind === 'usb_only' ? 'USB only' : undefined;
  if (sky) {
    const used = countUsed(sky);
    const tracked = countTracked(sky);
    const best = sky.sats.reduce((m, x) => Math.max(m, x.cno), 0);
    summary = (
      <>
        <Count>{`${sky.sats.length} / ${tracked} / ${used} view / tracked / used`}</Count>
        {best > 0 && <>{' · '}<Text tone={cnoTone(best)}>{best} dB-Hz</Text></>}
      </>
    );
  }
  return (
    <FoldCard title="Satellites" fold={fold} actions={sky ? <UsedCount sky={sky} /> : undefined} summary={summary}>
      {st.kind === 'usb_only' && <Text as="p" tone="muted">The satellite list comes over USB only.</Text>}
      {st.kind === 'unsupported' && (
        <Text as="p" tone="caution">This firmware does not report satellites (no /api/gps/sky). Flash the current firmware.</Text>
      )}
      {st.kind === 'error' && <Text as="p" tone="err">{st.message}</Text>}
      {st.kind === 'ok' && <SkyBody sky={st.sky} />}
    </FoldCard>
  );
}
