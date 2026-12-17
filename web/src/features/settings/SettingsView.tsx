// Settings: owner key, payload config (USB only), device info, device log.
// Below md: one column. md: key + device | payload config, log below.
// xl: key | config | device, log below. Grid areas in Settings.module.css.

import { OwnerKeyCard } from '@/features/owner-key';

import { ConfigCard } from './ConfigCard';
import { DeviceInfoCard } from './DeviceInfoCard';
import { DeviceLogCard } from './DeviceLogCard';
import s from './Settings.module.css';

export function SettingsView() {
  return (
    <div className={s.view}>
      <div className={s.page}>
        <div className={s.key}><OwnerKeyCard /></div>
        <div className={s.config}><ConfigCard /></div>
        <div className={s.device}><DeviceInfoCard /></div>
        <div className={s.logArea}><DeviceLogCard /></div>
      </div>
    </div>
  );
}
