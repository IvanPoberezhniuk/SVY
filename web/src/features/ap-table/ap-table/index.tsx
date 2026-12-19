// Sortable, filterable AP table. Renders at most MAX_ROWS rows; the filter
// narrows the rest. Live rows are re-rendered at most once per second.
// A click on a row picks the AP (the map pans to it); a double click also
// zooms the map in on it (onZoom).

import { useEffect, useMemo, useRef, useState } from 'react';

import { authClass, authName, cipherStr, phyStr, utcStr } from '@/core/format';
import { useThrottledValue } from '@/shared/hooks/use-throttled-value';
import { cx } from '@/shared/lib/cx';
import {
  Count, SearchField, sortCellProps, Table, TableBody, TableCell, TableContainer, TableEmptyRow, TableHead, TableRow,
  type Sort,
} from '@/shared/ui';

import { COLUMNS, MAX_ROWS, SEC_CLASS, SURVEY_COLUMNS, tableWidth } from './ap-table.constants';
import { colCh, filterSort, noTextSelect, posStr, sessionsStr } from './ap-table.helpers';
import s from './ap-table.module.css';
import { type Props, type SortKey } from './ap-table.types';

export function ApTable({ rows, selected, onPick, onZoom, throttleMs = 1000, bounded, className, onCount }: Props) {
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort<SortKey>>({ key: 'rssi', desc: true });
  const shownRows = useThrottledValue(rows, throttleMs);
  const sorted = useMemo(() => filterSort(shownRows, filter, sort.key, sort.desc), [shownRows, filter, sort]);
  const survey = shownRows.some((ap) => ap.sessions !== undefined);
  const columns = survey ? SURVEY_COLUMNS : COLUMNS;
  const body = useRef<HTMLTableSectionElement>(null);
  const count = sorted.length > MAX_ROWS
    ? `${MAX_ROWS} of ${sorted.length} shown (${shownRows.length})`
    : `${sorted.length} / ${shownRows.length}`;

  useEffect(() => { onCount?.(count); }, [onCount, count]);

  useEffect(() => {
    if (!selected) return;
    body.current?.querySelector(`tr[data-bssid="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    <div className={cx(s.table, className)}>
      <div className={s.bar}>
        <SearchField
          className={s.filter}
          placeholder={survey ? 'filter SSID / BSSID / security / #session' : 'filter SSID / BSSID / security'}
          aria-label="filter access points"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {!onCount && <Count>{count}</Count>}
      </div>
      <TableContainer className={cx(s.scroll, bounded && s.bounded)}>
        <Table fixed style={{ width: tableWidth(columns) }}>
          <colgroup>
            {columns.map((c) => <col key={c.key} style={{ width: `calc(${colCh(c)}ch + 2 * var(--space-3))` }} />)}
          </colgroup>
          <TableHead>
            <TableRow>
              {columns.map((c) => (
                <TableCell key={c.key} align={c.left ? 'left' : 'right'} {...sortCellProps(sort, c.key, setSort, !!c.num)}>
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
                {survey && <TableCell align="left" title={`seen in ${sessionsStr(ap)}`}>{sessionsStr(ap)}</TableCell>}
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
              <TableEmptyRow colSpan={columns.length}>
                {shownRows.length === 0 ? 'no access points yet' : 'no access points match the filter'}
              </TableEmptyRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  );
}
