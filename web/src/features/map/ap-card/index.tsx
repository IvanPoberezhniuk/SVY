// Info card for the selected AP, drawn above its marker. SvyMap renders it
// into an element the map backend positions (MapLibre Marker / canvas
// transform), so both maps show the same card. Shows only APs that have a
// position; the values follow the live table.

import { authName } from '@/core/format';
import { apPos, type ApRow } from '@/core/survey/aggregate';
import { vendorOf } from '@/core/survey/oui';
import { Icon } from '@/shared/ui';
import { rssiColor, useAccent } from '@/theme';

import s from './ap-card.module.css';

interface Props {
  ap: ApRow;
  onClose: () => void;
}

/** The card is over the map: a drag or wheel on it must not move the map. */
const stop = (e: { stopPropagation(): void }): void => e.stopPropagation();

export function ApCard({ ap, onClose }: Props) {
  useAccent(); // re-render on a colour theme change (signal dot colour)
  const p = apPos(ap);
  const vendor = vendorOf(ap.bssid);
  const hidden = ap.hidden || !ap.ssid;
  return (
    <div className={s.card} role="dialog" aria-label="access point" onPointerDown={stop} onWheel={stop} onClick={stop}>
      <div className={s.head}>
        <span className={hidden ? s.hidden : s.ssid} title={ap.ssid}>{hidden ? 'Hidden SSID' : ap.ssid}</span>
        <button type="button" className={s.close} aria-label="close" title="Close" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      <dl className={s.list}>
        <dt>Signal</dt>
        <dd>
          <span className={s.dot} style={{ background: rssiColor(ap.rssi) }} aria-hidden="true" />
          {ap.rssi} dBm
        </dd>
        <dt>Channel</dt>
        <dd>{ap.ch}</dd>
        <dt>Security</dt>
        <dd>{authName(ap.auth)}</dd>
        <dt>BSSID</dt>
        <dd>{ap.bssid}</dd>
        {vendor && (
          <>
            <dt>Vendor</dt>
            <dd>{vendor}</dd>
          </>
        )}
        {p && (
          <>
            {/* 5 decimals: about 1.1 m, the same as the AP table. */}
            <dt>Lat</dt>
            <dd>{p[0].toFixed(5)}</dd>
            <dt>Lon</dt>
            <dd>{p[1].toFixed(5)}</dd>
          </>
        )}
      </dl>
      <span className={s.arrow} aria-hidden="true" />
    </div>
  );
}
