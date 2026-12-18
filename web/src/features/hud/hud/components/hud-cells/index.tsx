import { useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Icon, ProgressRing, Stack, staleClass, toneClass } from '@/shared/ui';
import { clockStr, gpsView, recView, storageView } from '@/features/hud/hud-model';
import { useRecClock } from '@/features/hud/hooks/use-rec-clock';

import s from '../../hud.module.css';
import { RecRing } from '../rec-ring';

export function HudCells({ status }: { status: NonNullable<ReturnType<typeof useStatus>> }) {
  const gps = gpsView(status);
  const rec = recView(status);
  const recS = useRecClock(status.rec);
  const st = storageView(status);
  const scan = status.scan;
  const survey = status.survey;
  return (
    <>
      <a href="#status" className={cx(s.cell, s.cellLink)} title={gps.title}>
        <span className={cx(s.icon, toneClass(gps.tone))}><Icon name="gps" /></span>
        <Stack className={s.gpsText}>
          <span className={cx(s.v, toneClass(gps.tone))}>
            {gps.label && `${gps.label} `}{gps.sats}
            {gps.acc && (
              <>
                <span className={s.sep} aria-hidden> · </span>
                <span className={toneClass(gps.acc.tone)}>{gps.acc.text}</span>
              </>
            )}
          </span>
          <span className={cx(s.sub, gps.stale && staleClass)}>{gps.sub}</span>
        </Stack>
      </a>
      <a href="#live" className={cx(s.cell, s.cellLink)} title="Map and list of access points">
        <span className={cx(s.icon, toneClass(scan.run ? 'ok' : 'muted'), scan.run && s.pulse)}><Icon name={scan.run ? 'radar' : 'radarOff'} /></span>
        <Stack className={s.scanText}>
          <span className={cx(s.v, toneClass(scan.run ? 'ok' : 'muted'))}>{scan.run ? 'SCANNING' : 'SCAN OFF'}</span>
          <span className={cx(s.sub, survey.full && toneClass('caution'))}>{`${survey.aps} APs${survey.full ? ' FULL' : ''}`}</span>
        </Stack>
      </a>
      <div className={s.cell} title={rec.title}>
        <RecRing on={rec.on} session={status.rec.session} />
        {rec.on
          ? (
            <span className={cx(s.recText, s.recLive)}>
              <span className={s.recBig}>REC</span>
              <span className={s.recClock} role="timer" aria-label="recording time">{clockStr(recS)}</span>
            </span>
          )
          : (
            <Stack className={s.recText}>
              <span className={cx(s.v, toneClass(rec.tone))}>{rec.main}</span>
              <span className={s.sub}>{rec.sub}</span>
            </Stack>
          )}
      </div>
      <div className={s.cell} title={st.title}>
        <ProgressRing pct={st.pct} tone={st.tone} className={s.ring} label="storage used" />
        <Stack className={s.storageText}>
          <span className={cx(s.v, toneClass(st.tone))}>{st.main}</span>
          <span className={s.sub}>{st.sub}</span>
        </Stack>
      </div>
    </>
  );
}
