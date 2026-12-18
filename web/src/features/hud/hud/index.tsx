// Top HUD strip (connectionApp DashboardBar look): GPS, scan, AP count,
// recorder, storage, link. GPS values grey out when the fix is not `fix`.

import { store, useLink, useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Icon, ProgressRing, Skeleton, Stack, staleClass, toneClass, useConfirm } from '@/shared/ui';

import { clockStr, gpsView, isOffline, linkView, recView, storageView } from '../hud-model';
import { useRecClock } from '../hooks/use-rec-clock';
import s from './hud.module.css';

export function Hud() {
  const status = useStatus();
  const { link, name } = useLink();
  const lv = linkView(link);
  const confirm = useConfirm();

  const onLink = async (): Promise<void> => {
    if (isOffline(link)) return;
    if (await confirm({ title: 'Disconnect', message: `Disconnect from ${name}?`, confirmLabel: 'Disconnect' })) void store.disconnect();
  };

  // Until the ESP32 is connected and has sent a status, a skeleton covers the
  // island. The cells stay mounted underneath (visibility: hidden), so the bar
  // keeps its size and nothing remounts when the first status arrives.
  const waiting = isOffline(link) || status === null;

  return (
    <header className={cx(s.hud, waiting && s.waiting)} aria-busy={waiting}>
      {waiting && <Skeleton shape="rounded" className={s.skeleton} />}
      <div className={s.status}>
        {status === null ? <EmptyCells /> : <HudCells status={status} />}
      </div>
      <div className={s.linkCell}>
        <button type="button" className={cx(s.icon, s.link, toneClass(lv.tone))} aria-label="connection" title={lv.title} onClick={() => void onLink()}>
          <Icon name={lv.icon} />
        </button>
      </div>
    </header>
  );
}

// No device (or no status yet): the same cells with dashes, so the bar keeps
// its size and nothing jumps when the first status arrives.
function EmptyCells() {
  const muted = toneClass('muted');
  return (
    <>
      <a href="#status" className={cx(s.cell, s.cellLink)} title="GPS and connection details">
        <span className={cx(s.icon, muted)}><Icon name="gps" /></span>
        <Stack className={s.gpsText}>
          <span className={cx(s.v, muted)}>GPS —</span>
          <span className={s.sub}>no device</span>
        </Stack>
      </a>
      <a href="#live" className={cx(s.cell, s.cellLink)} title="Map and list of access points">
        <span className={cx(s.icon, muted)}><Icon name="radarOff" /></span>
        <Stack className={s.scanText}>
          <span className={cx(s.v, muted)}>SCAN —</span>
          <span className={s.sub}>— APs</span>
        </Stack>
      </a>
      <div className={s.cell}>
        <span className={s.recRing} />
        <Stack className={s.recText}>
          <span className={cx(s.v, muted)}>REC —</span>
          <span className={s.sub}>—</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <ProgressRing pct={0} className={s.ring} label="storage used" />
        <Stack className={s.storageText}>
          <span className={cx(s.v, muted)}>— free</span>
          <span className={s.sub}>storage</span>
        </Stack>
      </div>
    </>
  );
}

function HudCells({ status }: { status: NonNullable<ReturnType<typeof useStatus>> }) {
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

/** Record ring: always red. Off it is dim and empty; recording it blinks
 *  (like the record FAB on the map) with the session number inside. */
function RecRing({ on, session }: { on: boolean; session: number }) {
  const n = String(session);
  return (
    <span className={cx(s.recRing, on && s.recOn, on && n.length > 2 && s.recRingLong)} aria-hidden={!on}
      aria-label={on ? `session ${n}` : undefined} role={on ? 'img' : undefined}>
      {on ? n : null}
    </span>
  );
}
