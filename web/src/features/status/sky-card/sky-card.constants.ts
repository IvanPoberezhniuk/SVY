import { type SatKey } from './sky-card.types';

/** `wideOnly`: hidden on phones (sky.module.css .wideOnly). */
export const SAT_COLUMNS: { key: SatKey; label: string; left?: boolean; num?: boolean; wideOnly?: boolean }[] = [
  { key: 'sat', label: 'Sat', left: true },
  { key: 'system', label: 'System', left: true },
  { key: 'signal', label: 'Signal', left: true, wideOnly: true },
  { key: 'elevation', label: 'Elev', num: true },
  { key: 'azimuth', label: 'Az', num: true, wideOnly: true },
];

/** Satellites listed on a phone before "Show all". */
export const PHONE_ROWS = 8;
