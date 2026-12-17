// Sortable, filterable AP table. Renders at most MAX_ROWS rows; the filter
// narrows the rest. Live rows are re-rendered at most once per second.

import { useEffect, useMemo, useRef, useState } from 'react';

import { authClass, authName, cipherStr, phyStr, utcStr } from '@/core/format';
import type { ApRow } from '@/core/survey/aggregate';
import { useThrottledValue } from '@/shared/hooks/useThrottledValue';
import { cx } from '@/shared/lib/cx';
import { Icon, InputAdornment, Text, TextField } from '@/shared/ui';

import { colCh, COLUMNS, filterSort, TABLE_WIDTH, type SortKey } from './columns';
import s from './ApTable.module.css';

const MAX_ROWS = 400;
const SEC_CLASS = { open: s.secOpen, weak: s.secWeak, ok: s.secOk };

interface Props {
  rows: ApRow[];
  selected: string | null;
  onPick: (bssid: string) => void;
  /** Throttle re-renders for live data (ms). */
  throttleMs?: number;
  /** Cap the scroll area at half the screen (when not inside a drawer). */
  bounded?: boolean;
  className?: string;
  /** Report the "shown / total" label to the parent, which then renders it
   *  (the live drawer puts it in its header); the table then leaves it out. */
  onCount?: (label: string) => void;
}

export function ApTable({ rows, selected, onPick, throttleMs = 1000, bounded, className, onCount }: Props) {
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
      <div className={cx(s.scroll, bounded && s.bounded)}>
        <table style={{ width: TABLE_WIDTH }}>
          <colgroup>
            {COLUMNS.map((c) => <col key={c.key} style={{ width: `calc(${colCh(c)}ch + 2 * var(--space-3))` }} />)}
          </colgroup>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className={cx(c.left && s.left)} onClick={() => onSort(c.key, c.num)}>
                  {c.label}
                  {c.key === sort.key ? (sort.desc ? ' ▾' : ' ▴') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {sorted.slice(0, MAX_ROWS).map((ap) => (
              <tr key={ap.bssid} data-bssid={ap.bssid} className={cx(ap.bssid === selected && s.sel)} onClick={() => onPick(ap.bssid)}>
                <td className={cx(s.left, ap.hidden && s.muted)} title={ap.hidden ? undefined : ap.ssid}>{ap.hidden || !ap.ssid ? '<hidden>' : ap.ssid}</td>
                <td>{ap.bssid}</td>
                <td>{ap.ch}</td>
                <td className={SEC_CLASS[authClass(ap.auth)]} title={`${cipherStr(ap.cipher)} ${phyStr(ap.phy)}`}>{authName(ap.auth)}</td>
                <td>{ap.rssi}</td>
                <td>{ap.n}</td>
                <td className={s.muted}>{ap.last ? utcStr(ap.last).slice(11) : '—'}</td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr className={s.empty}>
                <td colSpan={COLUMNS.length}>{shownRows.length === 0 ? 'no access points yet' : 'no access points match the filter'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
