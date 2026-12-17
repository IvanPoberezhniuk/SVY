// Top HUD strip (connectionApp DashboardBar look): GPS, scan, AP count,
// recorder, storage, link. GPS values grey out when the fix is not `fix`.

import { store, useLink, useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Icon, ProgressBar, Stack, staleClass, toneClass, useConfirm } from '@/shared/ui';

import { gpsView, isOffline, linkView, recView, storagePct } from './hudModel';
import s from './Hud.module.css';

export function Hud() {
  const status = useStatus();
  const { link, name } = useLink();
  const lv = linkView(link);
  const confirm = useConfirm();

  const onLink = async (): Promise<void> => {
    if (isOffline(link)) return;
    if (await confirm({ title: 'Disconnect', message: `Disconnect from ${name}?`, confirmLabel: 'Disconnect' })) void store.disconnect();
  };

  return (
    <header className={cx(s.hud, isOffline(link) && s.offline)}>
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
      <div className={s.cell}>
        <span className={cx(s.icon, muted)}><Icon name="gps" /></span>
        <Stack className={s.gpsText}>
          <span className={cx(s.v, muted)}>GPS —</span>
          <span className={s.sub}>no device</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <span className={cx(s.icon, muted)}><Icon name="radarOff" /></span>
        <Stack className={s.scanText}>
          <span className={cx(s.v, muted)}>SCAN —</span>
          <span className={s.sub}>— APs</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <Stack className={s.recText}>
          <span className={cx(s.v, muted)}>REC —</span>
          <span className={s.sub}>—</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <Stack className={s.storage}>
          <ProgressBar pct={0} />
          <span className={s.sub}>—</span>
        </Stack>
      </div>
    </>
  );
}

function HudCells({ status }: { status: NonNullable<ReturnType<typeof useStatus>> }) {
  const gps = gpsView(status);
  const rec = recView(status);
  const pct = storagePct(status);
  const scan = status.scan;
  const survey = status.survey;
  return (
    <>
      <div className={s.cell}>
        <span className={cx(s.icon, toneClass(gps.tone))}><Icon name="gps" /></span>
        <Stack className={s.gpsText}>
          <span className={cx(s.v, toneClass(gps.tone))}>{gps.main}</span>
          <span className={cx(s.sub, gps.stale && staleClass)}>{gps.sub}</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <span className={cx(s.icon, toneClass(scan.run ? 'ok' : 'muted'), scan.run && s.pulse)}><Icon name={scan.run ? 'radar' : 'radarOff'} /></span>
        <Stack className={s.scanText}>
          <span className={cx(s.v, toneClass(scan.run ? 'ok' : 'muted'))}>{scan.run ? 'SCANNING' : 'SCAN OFF'}</span>
          <span className={cx(s.sub, survey.full && toneClass('caution'))}>{`${survey.aps} APs${survey.full ? ' FULL' : ''}`}</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <Stack className={s.recText}>
          <span className={cx(s.v, toneClass(rec.tone))}>{rec.main}</span>
          <span className={s.sub}>{rec.sub}</span>
        </Stack>
      </div>
      <div className={s.cell}>
        <Stack className={s.storage}>
          <ProgressBar pct={pct} />
          <span className={s.sub} title={`storage ${pct.toFixed(1)}% used`}>{`${pct.toFixed(0)}%`}</span>
        </Stack>
      </div>
    </>
  );
}
