// Status: everything about the connection while it runs. Connection and GPS
// on top, the satellites, the event timeline, device log last.
// Below md one column; md two columns, satellites full width, events | log.
// The HUD's GPS cell links here (#status).

import { ConnectionCard } from '../connection-card';
import { DeviceLogCard } from '../device-log-card';
import { EventsCard } from '../events-card';
import { GpsCard } from '../gps-card';
import { SkyCard } from '../sky-card';
import s from '../status.module.css';

export function StatusView({ active }: { active: boolean }) {
  return (
    <div className={s.view}>
      <div className={s.page}>
        <div className={s.conn}><ConnectionCard active={active} /></div>
        <div className={s.gps}><GpsCard /></div>
        <div className={s.skyArea}><SkyCard active={active} /></div>
        <div className={s.eventsArea}><EventsCard /></div>
        <div className={s.logArea}><DeviceLogCard /></div>
      </div>
    </div>
  );
}
