import { useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Icon, ProgressRing, Stack, staleClass, toneClass } from '@/shared/ui';
import { clockStr } from '@/core/format';
import { gpsView, recView, storageView } from '@/features/hud/hud-model';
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
        {/* Below md only (CSS): the icon and the satellite count. */}
        <span className={cx(s.compact, toneClass(gps.tone))} aria-label={gps.sats}>{status.gps.sats}</span>
        <Stack className={s.gpsText}>
          <span className={cx(s.v, toneClass(gps.tone))}>
            {gps.label && `${gps.label} `}{gps.sats}
            {gps.acc && (
              <>
                <span className={s.sep} aria-hidden> · </span>
                {gps.acc}
              </>
            )}
          </span>
          <span className={cx(s.sub, gps.stale && staleClass)}>{gps.sub}</span>
        </Stack>
      </a>
      <a href="#live" className={cx(s.cell, s.cellLink, !scan.run && !survey.full && s.off)} title="Map and list of access points">
        <span className={cx(s.icon, toneClass(scan.run ? 'ok' : 'muted'), scan.run && s.pulse)}><Icon name={scan.run ? 'radar' : 'radarOff'} /></span>
        <span className={cx(s.compact, survey.full ? toneClass('caution') : toneClass(scan.run ? 'ok' : 'muted'))} aria-label={`${survey.aps} APs`}>{survey.aps}</span>
        <Stack className={s.scanText}>
          <span className={cx(s.v, toneClass(scan.run ? 'ok' : 'muted'))}>{scan.run ? 'SCANNING' : 'SCAN OFF'}</span>
          <span className={cx(s.sub, survey.full && toneClass('caution'))}>{`${survey.aps} APs${survey.full ? ' FULL' : ''}`}</span>
        </Stack>
      </a>
      <div className={cx(s.cell, rec.tone === 'muted' && s.off)} title={rec.title}>
        <RecRing on={rec.on} session={status.rec.session} />
        {rec.on && <span className={cx(s.compact, s.recClock)}>{clockStr(recS)}</span>}
        {rec.on
          ? (
            <Stack className={s.recText}>
              <span className={cx(s.v, toneClass(rec.tone))}>{rec.main}</span>
              <span className={cx(s.sub, s.recTime)} role="timer" aria-label="recording time">{clockStr(recS)}</span>
            </Stack>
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
