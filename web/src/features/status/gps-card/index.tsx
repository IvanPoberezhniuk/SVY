// Everything the payload reports about the GPS, plus a plain-language hint
// (no NMEA / no satellites / weak fix / good 3D fix). Error counters show only
// once one is above 0; until then a single "Errors: none" row.

import { latLonStr } from '@/core/format';
import { formatAccuracy, gpsHint, hdopAccuracyM, hdopQuality } from '@/core/status-events';
import { gpsView } from '@/features/hud';
import { useLink, useLive } from '@/store';
import { CardSkeleton, copyText, KeyValue, Text, staleClass, type KvItem } from '@/shared/ui';

import { CARD_H } from '../card-heights';
import { FoldCard } from '../fold-card';
import { type Fold } from '../fold-card/fold-card.types';
import { type SkyState } from '../hooks/use-sky';
import s from '../status.module.css';

import { FIX_SHORT, REJECT_PARTS } from './gps-card.constants';
import { satTone, utcClock } from './gps-card.helpers';

export function GpsCard({ fold, sky }: { fold: Fold; sky: SkyState }) {
  const { s: st, rate } = useLive(['status'], (x) => ({ s: x.status, rate: x.nmeaPerS }));
  const { link } = useLink();
  // Connecting, or connected and waiting for the first status.
  if (!st && link !== 'down') return <CardSkeleton height={link === 'ble' ? CARD_H.gpsBle : CARD_H.gps} />;
  if (!st) {
    return (
      <FoldCard title="GPS" fold={fold} summary="not connected">
        <Text as="p" tone="muted">Connect the payload to see the GPS.</Text>
      </FoldCard>
    );
  }
  const g = st.gps;
  const view = gpsView(st);
  // Fix mode (2D/3D) comes with the satellite list (USB only).
  const fixMode = sky.kind === 'ok' && sky.sky.seen ? sky.sky.fixMode : undefined;
  const hint = gpsHint(st, rate, fixMode);
  const hq = hdopQuality(g.hdop);
  const acc = hdopAccuracyM(g.hdop);
  const old = g.status !== 'fix' ? staleClass : undefined;
  const pos = latLonStr(g.lat, g.lon, 6);
  const copyPos = (): void => {
    void copyText(pos, 'position copied');
  };

  const items: KvItem[] = [
    { k: 'Sats used', v: `${g.sats}${g.sats < 4 ? ' (need 4+ for 3D)' : ''}`, tone: satTone(g.sats) },
    { k: 'HDOP', v: g.hdop === null ? '—' : `${g.hdop.toFixed(2)} (${hq.label})`, tone: hq.tone },
    {
      k: g.status === 'fix' ? 'Position' : 'Last position',
      v: g.has_position
        ? <button type="button" className={`${s.copy} ${old ?? ''}`} title="Copy position" onClick={copyPos}>{pos}</button>
        : 'none yet',
    },
  ];
  if (!st.partial) {
    const e = g.err;
    const rejected = e ? REJECT_PARTS.filter(([key]) => e[key] > 0) : [];
    const clean = g.errors === 0 && g.overflows === 0;
    items.push(
      { k: 'Altitude', v: g.has_position ? <span className={old}>{g.alt_m.toFixed(1)} m</span> : '—' },
      { k: 'Speed', v: g.has_position ? <span className={old}>{g.speed_kmh.toFixed(1)} km/h, {g.course_deg.toFixed(0)}°</span> : '—' },
      {
        k: 'UTC',
        v: g.utc
          ? <span title={g.utc}>{utcClock(g.utc)}{g.time_valid ? '' : ' (not valid yet)'}</span>
          : 'not yet (recording waits for it)',
        tone: g.time_valid ? 'ok' : 'warn',
      },
      {
        k: 'NMEA',
        v: `${g.sentences}${rate !== null ? ` (${rate.toFixed(1)}/s)` : ''}`,
        tone: rate === 0 || g.sentences === 0 ? 'err' : 'ok',
      },
    );
    if (clean) items.push({ k: 'Errors', v: 'none', tone: 'ok' });
    if (e && g.errors > 0) {
      items.push({
        k: 'Rejected',
        v: (
          <span title={`${g.errors} rejected: ${REJECT_PARTS.map(([key, , full]) => `${e[key]} ${full}`).join(', ')}`}>
            {[String(g.errors), ...rejected.map(([key, short]) => `${short} ${e[key]}`)].join(' · ')}
          </span>
        ),
        tone: e.format > 0 ? 'err' : e.checksum > 0 ? 'caution' : null,
      });
      if (e.format > 0 && g.last_bad) items.push({ k: 'Last rejected', v: g.last_bad, tone: 'err' });
    } else if (!e && g.errors > 0) {
      items.push({ k: 'NMEA errors', v: String(g.errors), tone: 'caution' });
    }
    if (g.overflows > 0) items.push({ k: 'UART overflows', v: String(g.overflows), tone: 'err' });
  }

  const summary = (
    <>
      <Text tone={view.tone}>{FIX_SHORT[g.status]}{fixMode === 2 || fixMode === 3 ? ` ${fixMode}D` : ''}</Text>
      {' · '}
      <Text tone={satTone(g.sats)}>{g.sats} sats</Text>
      {acc !== null && <>{' · '}<Text tone={hq.tone}>{formatAccuracy(acc)}</Text></>}
    </>
  );

  return (
    <FoldCard title="GPS" fold={fold} summary={summary}>
      <Text as="p" tone={hint.tone} role="status">{hint.text}</Text>
      <KeyValue items={items} wrap="normal" />
      {st.partial && <Text as="p" tone="muted">Over Bluetooth only fix, satellites, HDOP and position arrive. Use USB for time, altitude and NMEA counters.</Text>}
    </FoldCard>
  );
}
