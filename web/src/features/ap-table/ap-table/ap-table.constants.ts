import s from './ap-table.module.css';
import { colCh } from './ap-table.helpers';
import { type SortKey } from './ap-table.types';

export const MAX_ROWS = 400;
export const SEC_CLASS = { open: s.secOpen, weak: s.secWeak, ok: s.secOk };

/** `ch`: the widest value the column can hold, in characters (the table
 *  font is monospace). Columns are sized for it up front, so the table keeps
 *  one width whatever the rows or the filter. SSID is capped at 20 (longer
 *  names end in "…", full name in the tooltip). Text is right-aligned except
 *  `left` columns (every header carries a fixed-width sort icon, so labels
 *  never shift); `num` columns sort high-to-low first. */
export interface Column { key: SortKey; label: string; ch: number; num?: boolean; left?: boolean }

export const COLUMNS: Column[] = [
  { key: 'ssid', label: 'SSID', ch: 20, left: true },
  { key: 'bssid', label: 'BSSID', ch: 17 },        // aa:bb:cc:dd:ee:ff
  { key: 'ch', label: 'Ch', ch: 2, num: true },
  { key: 'auth', label: 'Security', ch: 17 },      // WPA2-PSK/WPA3-SAE
  { key: 'rssi', label: 'dBm', ch: 4, num: true }, // -100
  { key: 'n', label: 'Seen', ch: 6, num: true },
  { key: 'last', label: 'Last', ch: 9, num: true },// HH:MM:SSZ
  { key: 'pos', label: 'Position', ch: 22 },       // -33.12345, -151.12345
];

/** Merged survey: the sessions each AP was seen in, right after its name so
 *  it shows on a phone too. A longer list ends in "…", in full in the tooltip. */
export const SURVEY_COLUMNS: Column[] = [
  COLUMNS[0]!,
  { key: 'sessions', label: 'Sessions', ch: 14, left: true }, // #10, #11, #12
  ...COLUMNS.slice(1),
];

/** Total table width: every column plus its two space-3 paddings. */
export const tableWidth = (cols: Column[]): string =>
  `calc(${cols.reduce((n, c) => n + colCh(c), 0)}ch + ${cols.length * 2} * var(--space-3))`;
