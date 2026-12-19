// Status: everything about the connection while it runs. Connection and GPS
// on top, the satellites, the event timeline, device log last.
// Below md one column; md two columns; satellites, events and
// the device log each take a full row. Each card folds to its title and a
// one-line summary: below md only Connection and GPS start open.
// The HUD's GPS cell links here (#status).

import { useState } from 'react';

import { media } from '@/theme';

import { ConnectionCard } from '../connection-card';
import { DeviceLogCard } from '../device-log-card';
import { EventsCard } from '../events-card';
import { type Fold } from '../fold-card/fold-card.types';
import { GpsCard } from '../gps-card';
import { useSky } from '../hooks/use-sky';
import { SkyCard } from '../sky-card';
import s from '../status.module.css';

import { CARDS, PHONE_OPEN, type CardId } from './status-view.constants';

export function StatusView({ active }: { active: boolean }) {
  const [open, setOpen] = useState<ReadonlySet<CardId>>(
    () => new Set(window.matchMedia(media.up('md')).matches ? CARDS : PHONE_OPEN),
  );
  const fold = (id: CardId): Fold => ({
    open: open.has(id),
    onToggle: () => setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
  });
  // One poll for the satellite card and the GPS card's fix mode (2D/3D).
  const sky = useSky(active);
  return (
    <div className={s.view}>
      <div className={s.page}>
        <div className={s.conn}><ConnectionCard active={active} fold={fold('conn')} /></div>
        <div className={s.gps}><GpsCard fold={fold('gps')} sky={sky} /></div>
        <div className={s.skyArea}><SkyCard st={sky} fold={fold('sky')} /></div>
        <div className={s.eventsArea}><EventsCard fold={fold('events')} /></div>
        <div className={s.logArea}><DeviceLogCard fold={fold('log')} /></div>
      </div>
    </div>
  );
}
