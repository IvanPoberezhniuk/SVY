// Top HUD strip (connectionApp DashboardBar look): GPS, scan, AP count,
// recorder, storage, link. Working = the theme's accent, off = grey (see
// .hud in hud.module.css); GPS values grey out when the fix is not `fix`.

import { store, useLink, useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Icon, Skeleton, toneClass, useConfirm } from '@/shared/ui';

import { isOffline, linkView } from '../hud-model';
import s from './hud.module.css';

import { EmptyCells } from './components/empty-cells';
import { HudCells } from './components/hud-cells';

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
