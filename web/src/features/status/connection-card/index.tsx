// Link to the payload: which transport, whether statuses still arrive, USB
// frame counters and Bluetooth state.

import { durationStr } from '@/core/format';
import { isOffline, linkView } from '@/features/hud';
import { useLink, useLive } from '@/store';
import { CardSkeleton, KeyValue, Text, type KvItem, type Tone } from '@/shared/ui';

import { CARD_H } from '../card-heights';
import { FoldCard } from '../fold-card';
import { type Fold } from '../fold-card/fold-card.types';
import { clock, useNow } from '../hooks/use-now';

import { LINK_NAME, LINK_SHORT } from './connection-card.constants';

export function ConnectionCard({ active, fold }: { active: boolean; fold: Fold }) {
  const { link, error, name } = useLink();
  const { s, at, count } = useLive(['status'], (st) => ({ s: st.status, at: st.statusAt, count: st.statusCount }));
  const now = useNow(active);
  const online = !isOffline(link);
  // `now` ticks once a second, so a status newer than the tick gives a small negative age.
  const age = at > 0 ? Math.max(0, now - at) : null;
  // Status arrives at 1 Hz over USB and on change over BLE.
  const ageTone: Tone = age === null ? 'muted' : link === 'ble' ? 'muted' : age < 3000 ? 'ok' : age < 6000 ? 'warn' : 'err';

  // Link and device name in one row ("USB · SVY-1A2B"); the long link name is its tooltip.
  const device = online || name ? name : '';
  const linkTone = linkView(link).tone;
  const ageText = age === null ? 'none yet' : `${(age / 1000).toFixed(1)} s ago`;
  const items: KvItem[] = [
    { k: 'Link', v: <span title={LINK_NAME[link]}>{device ? `${LINK_SHORT[link]} · ${device}` : LINK_SHORT[link]}</span>, tone: linkTone },
  ];
  if (error) items.push({ k: 'Last error', v: error, tone: 'err' });
  items.push({
    k: 'Last status',
    v: <span title={age === null ? undefined : `at ${clock(at)}, ${count} received`}>{ageText}</span>,
    tone: ageTone,
  });
  if (s && !s.partial) {
    items.push({ k: 'Firmware', v: s.fw }, { k: 'Uptime', v: durationStr(s.uptime_ms) });
    // Connected over USB the host is always seen: only "not seen" is news.
    if (!s.link.usb) items.push({ k: 'USB host', v: 'not seen', tone: 'warn' });
    if (s.link.rx_errors > 0) {
      items.push({ k: 'USB rx / err', v: `${s.link.rx_frames} / ${s.link.rx_errors}`, tone: 'caution' });
    }
    items.push({
      k: 'Bluetooth', v: s.ble.on ? (s.ble.connected ? 'client connected' : 'advertising') : 'off', tone: s.ble.on ? 'ok' : 'muted',
    });
  } else if (s) {
    items.push({ k: 'USB host', v: s.link.usb ? 'seen' : 'not seen' });
  }

  // Connecting, or connected and waiting for the first status.
  if (!s && link !== 'down') return <CardSkeleton height={link === 'ble' ? CARD_H.connBle : CARD_H.conn} />;

  return (
    <FoldCard title="Connection" fold={fold} summary={(
      <>
        <Text tone={linkTone}>{LINK_SHORT[link]}</Text>
        {age !== null && <>{' · '}<Text tone={ageTone}>{ageText}</Text></>}
      </>
    )}>
      <KeyValue items={items} wrap="normal" />
    </FoldCard>
  );
}
