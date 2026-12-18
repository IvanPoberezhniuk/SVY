// Settings: owner key, appearance (colour theme) and payload config (USB
// only). Device info and the device log live in the Status view. Below md:
// one column; md: key and appearance | config.

import { OwnerKeyCard } from '@/features/owner-key';

import { AppearanceCard } from '../appearance-card';
import { ConfigCard } from '../config-card';
import s from '../settings.module.css';

export function SettingsView() {
  return (
    <div className={s.view}>
      <div className={s.page}>
        <div className={s.key}><OwnerKeyCard /></div>
        <div className={s.look}><AppearanceCard /></div>
        <div className={s.config}><ConfigCard /></div>
      </div>
    </div>
  );
}
