import { useMemo, useState } from 'react';

import { type Sat } from '@/core/gnss';
import { cx } from '@/shared/lib/cx';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@/shared/ui';
import { cnoClass } from '@/features/status/sky-style';
import s from '@/features/status/sky.module.css';

import { type SatKey } from '../../sky-card.types';
import { satCompare } from '../../sky-card.helpers';
import { SAT_COLUMNS } from '../../sky-card.constants';

export function SatTable({ sats }: { sats: Sat[] }) {
  const [sort, setSort] = useState<{ key: SatKey; desc: boolean }>({ key: 'cno', desc: true });
  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    // Ties keep the module's order (Array.prototype.sort is stable).
    return [...sats].sort((a, b) => dir * satCompare(sort.key, a, b));
  }, [sats, sort]);
  const onSort = (key: SatKey, num?: boolean): void =>
    setSort((p) => (p.key === key ? { key, desc: !p.desc } : { key, desc: !!num }));
  const head = (key: SatKey, label: string, left?: boolean, num?: boolean, className?: string) => (
    <TableCell key={key} align={left ? 'left' : 'right'} className={className}
      sortDirection={key === sort.key && (sort.desc ? 'desc' : 'asc')}
      onSort={() => onSort(key, num)}>
      {label}
    </TableCell>
  );

  return (
    <TableContainer className={cx(s.panel, s.scroll)}>
      <Table>
        <TableHead>
          <TableRow>
            {SAT_COLUMNS.map((c) => head(c.key, c.label, c.left, c.num))}
            {head('cno', 'C/N0', false, true, s.barCol)}
            {head('used', 'Used', false, true)}
          </TableRow>
        </TableHead>
        <TableBody>
          {sorted.map((x) => (
            <TableRow key={x.key} faint={x.cno === 0}>
              <TableCell align="left">{`${x.letter}${x.prn}`}</TableCell>
              <TableCell align="left">{x.system}</TableCell>
              <TableCell align="left">{x.signal || '—'}</TableCell>
              <TableCell>{x.elevation === null ? '—' : `${x.elevation}°`}</TableCell>
              <TableCell>{x.azimuth === null ? '—' : `${x.azimuth}°`}</TableCell>
              {/* Value and bar in one cell, under one header. */}
              <TableCell className={cnoClass(x.cno)}>
                <span className={s.cno}>
                  <span className={s.cnoValue}>{x.cno > 0 ? x.cno : '—'}</span>
                  <span className={s.bar}><span className={s.fill} style={{ width: `${Math.min(100, (x.cno / 50) * 100)}%` }} /></span>
                </span>
              </TableCell>
              <TableCell className={x.used ? cnoClass(x.cno) : undefined}>{x.used ? 'yes' : ''}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
