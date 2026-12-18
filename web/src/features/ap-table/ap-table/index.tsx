// Sortable, filterable AP table. Renders at most MAX_ROWS rows; the filter
// narrows the rest. Live rows are re-rendered at most once per second.
// A click on a row picks the AP (the map pans to it); a double click also
// zooms the map in on it (onZoom).

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

import { authClass, authName, cipherStr, phyStr, utcStr } from '@/core/format';
import type { ApRow } from '@/core/survey/aggregate';
import { useThrottledValue } from '@/shared/hooks/use-throttled-value';
import { cx } from '@/shared/lib/cx';
import {
  Icon, InputAdornment, Table, TableBody, TableCell, TableContainer, TableEmptyRow, TableHead, TableRow, Text, TextField,
} from '@/shared/ui';

import { colCh, COLUMNS, filterSort, posStr, TABLE_WIDTH, type SortKey } from './ap-table.constants';
import s from './ap-table.module.css';

const MAX_ROWS = 400;
const SEC_CLASS = { open: s.secOpen, weak: s.secWeak, ok: s.secOk };

/** The second press of a double click would select the cell's word. */
const noTextSelect = (e: MouseEvent): void => {
  if (e.detail > 1) e.preventDefault();
};

interface Props {
  rows: ApRow[];
  selected: string | null;
  onPick: (bssid: string) => void;
  /** Row double-clicked (after its two clicks picked it): zoom the map in on it. */
  onZoom?: (bssid: string) => void;
  /** Throttle re-renders for live data (ms). */
  throttleMs?: number;
  /** Cap the scroll area at half the screen (when not inside a drawer). */
  bounded?: boolean;
  className?: string;
  /** Report the "shown / total" label to the parent, which then renders it
   *  (the live drawer puts it in its header); the table then leaves it out. */
  onCount?: (label: string) => void;
}

export function ApTable({ rows, selected, onPick, onZoom, throttleMs = 1000, bounded, className, onCount }: Props) {
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rssi', desc: true });
  const shownRows = useThrottledValue(rows, throttleMs);
  const sorted = useMemo(() => filterSort(shownRows, filter, sort.key, sort.desc), [shownRows, filter, sort]);
  const body = useRef<HTMLTableSectionElement>(null);
  const count = sorted.length > MAX_ROWS
    ? `${MAX_ROWS} of ${sorted.length} shown (${shownRows.length} APs)`
    : `${sorted.length} / ${shownRows.length} APs`;

  useEffect(() => { onCount?.(count); }, [onCount, count]);

  useEffect(() => {
    if (!selected) return;
    body.current?.querySelector(`tr[data-bssid="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const onSort = (key: SortKey, num?: boolean): void =>
    setSort((p) => (p.key === key ? { key, desc: !p.desc } : { key, desc: !!num }));

  return (
    <div className={cx(s.table, className)}>
      <div className={s.bar}>
        <TextField
          type="search"
          size="small"
          className={s.filter}
          placeholder="filter SSID / BSSID / security"
          aria-label="filter access points"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          startAdornment={<InputAdornment position="start"><Icon name="search" /></InputAdornment>}
        />
        {!onCount && <Text tone="muted">{count}</Text>}
      </div>
      <TableContainer className={cx(s.scroll, bounded && s.bounded)}>
        <Table fixed style={{ width: TABLE_WIDTH }}>
          <colgroup>
            {COLUMNS.map((c) => <col key={c.key} style={{ width: `calc(${colCh(c)}ch + 2 * var(--space-3))` }} />)}
          </colgroup>
          <TableHead>
            <TableRow>
              {COLUMNS.map((c) => (
                <TableCell key={c.key} align={c.left ? 'left' : 'right'}
                  sortDirection={c.key === sort.key && (sort.desc ? 'desc' : 'asc')}
                  onSort={() => onSort(c.key, c.num)}>
                  {c.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody ref={body}>
            {sorted.slice(0, MAX_ROWS).map((ap) => (
              <TableRow key={ap.bssid} data-bssid={ap.bssid} selected={ap.bssid === selected} onClick={() => onPick(ap.bssid)}
                onDoubleClick={onZoom && (() => onZoom(ap.bssid))} onMouseDown={onZoom && noTextSelect}>
                <TableCell align="left" muted={ap.hidden} title={ap.hidden ? undefined : ap.ssid}>{ap.hidden || !ap.ssid ? '<hidden>' : ap.ssid}</TableCell>
                <TableCell>{ap.bssid}</TableCell>
                <TableCell>{ap.ch}</TableCell>
                <TableCell className={SEC_CLASS[authClass(ap.auth)]} title={`${cipherStr(ap.cipher)} ${phyStr(ap.phy)}`}>{authName(ap.auth)}</TableCell>
                <TableCell>{ap.rssi}</TableCell>
                <TableCell>{ap.n}</TableCell>
                <TableCell muted>{ap.last ? utcStr(ap.last).slice(11) : '—'}</TableCell>
                <TableCell muted={!posStr(ap)} title={ap.est ? 'RSSI-weighted centroid of all sightings with a fix' : ap.best ? 'position of the strongest sighting' : 'no sighting had a GPS fix'}>{posStr(ap) ?? '—'}</TableCell>
              </TableRow>
            ))}
            {sorted.length === 0 && (
              <TableEmptyRow colSpan={COLUMNS.length}>
                {shownRows.length === 0 ? 'no access points yet' : 'no access points match the filter'}
              </TableEmptyRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  );
}
