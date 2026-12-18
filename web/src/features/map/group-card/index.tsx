// List of the APs in a group that cannot split (they share one spot), drawn
// above the group like ApCard. Picking a row selects that AP.

import type { ApRow } from '@/core/survey/aggregate';
import { Icon } from '@/shared/ui';
import { rssiColor, useAccent } from '@/theme';

import s from '../ap-card/ap-card.module.css';

interface Props {
  aps: ApRow[];
  onPick: (bssid: string) => void;
  onClose: () => void;
}

const stop = (e: { stopPropagation(): void }): void => e.stopPropagation();

export function GroupCard({ aps, onPick, onClose }: Props) {
  useAccent(); // re-render on a colour theme change (signal dot colours)
  const rows = [...aps].sort((a, b) => b.rssi - a.rssi);
  return (
    <div className={s.card} role="dialog" aria-label="access points here" onPointerDown={stop} onWheel={stop} onClick={stop}>
      <div className={s.head}>
        <span className={s.title}>{aps.length} APs here</span>
        <button type="button" className={s.close} aria-label="close" title="Close" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      <ul className={s.rows}>
        {rows.map((ap) => {
          const hidden = ap.hidden || !ap.ssid;
          return (
            <li key={ap.bssid}>
              <button type="button" className={s.row} onClick={() => onPick(ap.bssid)} title={ap.bssid}>
                <span className={s.dot} style={{ background: rssiColor(ap.rssi) }} aria-hidden="true" />
                <span className={hidden ? s.rowHidden : s.rowName}>{hidden ? 'Hidden' : ap.ssid}</span>
                <span className={s.rowRssi}>{ap.rssi} dBm</span>
              </button>
            </li>
          );
        })}
      </ul>
      <span className={s.arrow} aria-hidden="true" />
    </div>
  );
}
