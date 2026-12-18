// Everything the payload reports about the GPS, plus a plain-language hint
// (no NMEA / no satellites / weak fix / good fix).

import { gpsHint, hdopQuality } from '@/core/status-events';
import { gpsView } from '@/features/hud';
import { useLink, useLive } from '@/store';
import { Card, CardSkeleton, KeyValue, Text, staleClass, type KvItem, type Tone } from '@/shared/ui';

import { CARD_H } from '../card-heights';

const FIX_LABEL = { fix: 'FIX', no_fix: 'NO FIX', stale: 'STALE (no new position)', not_present: 'NO GPS DATA' } as const;

const satTone = (n: number): Tone => (n === 0 ? 'err' : n < 4 ? 'warn' : n < 6 ? 'caution' : 'ok');

export function GpsCard() {
  const { s, rate } = useLive(['status'], (st) => ({ s: st.status, rate: st.nmeaPerS }));
  const { link } = useLink();
  // Connecting, or connected and waiting for the first status.
  if (!s && link !== 'down') return <CardSkeleton height={link === 'ble' ? CARD_H.gpsBle : CARD_H.gps} />;
  if (!s) {
    return (
      <Card title="GPS">
        <Text as="p" tone="muted">Connect the payload to see the GPS.</Text>
      </Card>
    );
  }
  const g = s.gps;
  const view = gpsView(s);
  const hint = gpsHint(s, rate);
  const hq = hdopQuality(g.hdop);
  const old = g.status !== 'fix' ? staleClass : undefined;

  const items: KvItem[] = [
    { k: 'Fix', v: FIX_LABEL[g.status], tone: view.tone },
    { k: 'Satellites used', v: `${g.sats}${g.sats < 4 ? ' (need 4+ for 3D)' : ''}`, tone: satTone(g.sats) },
    { k: 'HDOP', v: g.hdop === null ? '—' : `${g.hdop.toFixed(2)} (${hq.label})`, tone: hq.tone },
    {
      k: g.status === 'fix' ? 'Position' : 'Last position',
      v: g.has_position ? <span className={old}>{g.lat.toFixed(7)}, {g.lon.toFixed(7)}</span> : 'none yet',
    },
  ];
  if (!s.partial) {
    items.push(
      { k: 'Altitude', v: g.has_position ? <span className={old}>{g.alt_m.toFixed(1)} m</span> : '—' },
      { k: 'Speed / course', v: g.has_position ? <span className={old}>{g.speed_kmh.toFixed(1)} km/h, {g.course_deg.toFixed(0)}°</span> : '—' },
      { k: 'UTC', v: g.utc ?? 'not yet', tone: g.time_valid ? 'ok' : 'warn' },
      { k: 'Time valid', v: g.time_valid ? 'yes' : 'no (recording waits for it)', tone: g.time_valid ? 'ok' : 'warn' },
      {
        k: 'NMEA sentences',
        v: `${g.sentences}${rate !== null ? ` (${rate.toFixed(1)}/s)` : ''}`,
        tone: rate === 0 || g.sentences === 0 ? 'err' : 'ok',
      },
      g.err
        ? {
          k: 'Rejected lines',
          v: `${g.errors}: ${g.err.binary} cut by UBX binary (normal), ${g.err.checksum} bad checksum, ${g.err.format} bad fields, ${g.err.long} too long`,
          tone: g.err.format > 0 ? 'err' : g.err.checksum > 0 ? 'caution' : null,
        }
        : { k: 'NMEA errors', v: String(g.errors), tone: g.errors > 0 ? 'caution' : null },
      ...(g.err && g.err.format > 0 && g.last_bad ? [{ k: 'Last rejected', v: g.last_bad, tone: 'err' as const }] : []),
      { k: 'UART overflows', v: String(g.overflows), tone: g.overflows > 0 ? 'err' : null },
    );
  }

  return (
    <Card title="GPS">
      <Text as="p" tone={hint.tone} role="status">{hint.text}</Text>
      <KeyValue items={items} wrap="normal" />
      {s.partial && <Text as="p" tone="muted">Over Bluetooth only fix, satellites, HDOP and position arrive. Use USB for time, altitude and NMEA counters.</Text>}
    </Card>
  );
}
