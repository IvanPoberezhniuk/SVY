import { type SatKey } from './sky-card.types';

export const SAT_COLUMNS: { key: SatKey; label: string; left?: boolean; num?: boolean }[] = [
  { key: 'sat', label: 'Sat', left: true },
  { key: 'system', label: 'System', left: true },
  { key: 'signal', label: 'Signal', left: true },
  { key: 'elevation', label: 'Elev', num: true },
  { key: 'azimuth', label: 'Az', num: true },
];
