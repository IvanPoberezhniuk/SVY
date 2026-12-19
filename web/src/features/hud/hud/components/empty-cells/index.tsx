import { cx } from '@/shared/lib/cx';
import { Icon, ProgressRing, Stack, toneClass } from '@/shared/ui';

import s from '../../hud.module.css';

// No device (or no status yet): the same cells with dashes, so the bar keeps
// its size and nothing jumps when the first status arrives.
export function EmptyCells() {
  const muted = toneClass('muted');
  return (
    <>
      <a href="#status" className={cx(s.cell, s.cellLink)} title="GPS and connection details">
        <span className={cx(s.icon, muted)}><Icon name="gps" /></span>
        <span className={cx(s.compact, muted)}>—</span>
        <Stack className={s.gpsText}>
          <span className={cx(s.v, muted)}>GPS —</span>
          <span className={s.sub}>no device</span>
        </Stack>
      </a>
      <a href="#live" className={cx(s.cell, s.cellLink)} title="Map and list of access points">
        <span className={cx(s.icon, muted)}><Icon name="radarOff" /></span>
        <span className={cx(s.compact, muted)}>—</span>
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
