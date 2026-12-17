// Settings: owner key and payload config (USB only). Device info and the
// device log live in the Status view. Below md: one column; md: key | config.

import { OwnerKeyCard } from '@/features/owner-key';

import { ConfigCard } from './ConfigCard';
import s from './Settings.module.css';

export function SettingsView() {
  return (
    <div className={s.view}>
      <div className={s.page}>
        <div className={s.key}><OwnerKeyCard /></div>
        <div className={s.config}><ConfigCard /></div>
      </div>
    </div>
  );
}
