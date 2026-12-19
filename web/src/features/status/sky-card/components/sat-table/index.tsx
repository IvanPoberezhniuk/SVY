import { useMemo, useState } from 'react';

import { type Sat } from '@/core/gnss';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { cx } from '@/shared/lib/cx';
import {
  Button, sortCellProps, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, type Sort,
} from '@/shared/ui';
import { media } from '@/theme';
import { cnoClass } from '@/features/status/sky-style';
import s from '@/features/status/sky.module.css';

import { type SatKey } from '../../sky-card.types';
import { satCompare } from '../../sky-card.helpers';
import { PHONE_ROWS, SAT_COLUMNS } from '../../sky-card.constants';
import { SignalBar } from './components/signal-bar';

export function SatTable({ sats }: { sats: Sat[] }) {
  const [sort, setSort] = useState<Sort<SatKey>>({ key: 'cno', desc: true });
  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    // Ties keep the module's order (Array.prototype.sort is stable).
    return [...sats].sort((a, b) => dir * satCompare(sort.key, a, b));
  }, [sats, sort]);
  // Phones: the strongest few first, the rest behind "Show all".
  const phone = useMediaQuery(media.down('sm'));
  const [all, setAll] = useState(false);
  const shown = phone && !all ? sorted.slice(0, PHONE_ROWS) : sorted;
  const head = (key: SatKey, label: string, left?: boolean, num?: boolean, className?: string) => (
    <TableCell key={key} align={left ? 'left' : 'right'} className={className} {...sortCellProps(sort, key, setSort, !!num)}>
      {label}
    </TableCell>
  );

  return (
    <div className={s.satList}>
      <TableContainer className={cx(s.panel, s.scroll)}>
        <Table>
          <TableHead>
            <TableRow>
              {SAT_COLUMNS.map((c) => head(c.key, c.label, c.left, c.num, c.wideOnly ? s.wideOnly : undefined))}
              {head('cno', 'C/N0', false, true, s.barCol)}
              {head('used', 'Used', false, true, s.wideOnly)}
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((x) => (
              <TableRow key={x.id} faint={x.cno === 0}>
                {/* Phones: the Used column folds into a dot before the id, as in
                    the plot (filled = used, ring = tracked). */}
                <TableCell align="left">
                  <span className={s.satId}>
                    <span className={cx(s.satDot, x.used ? s.dotUsed : x.cno > 0 ? s.dotTracked : s.dotNone, cnoClass(x.cno))}
                      title={x.used ? 'used in the fix' : x.cno > 0 ? 'tracked' : 'no signal'} />
                    {`${x.letter}${x.prn}`}
                  </span>
                </TableCell>
                <TableCell align="left">{x.system}</TableCell>
                <TableCell align="left" className={s.wideOnly}>{x.signal || '—'}</TableCell>
                <TableCell>{x.elevation === null ? '—' : `${x.elevation}°`}</TableCell>
                <TableCell className={s.wideOnly}>{x.azimuth === null ? '—' : `${x.azimuth}°`}</TableCell>
                {/* Value and bar in one cell, under one header. */}
                <TableCell className={cnoClass(x.cno)}>
                  <span className={s.cno}>
                    <span className={s.cnoValue}>{x.cno > 0 ? x.cno : '—'}</span>
                    <SignalBar pct={Math.min(100, (x.cno / 50) * 100)} />
                  </span>
                </TableCell>
                <TableCell className={cx(s.wideOnly, x.used ? cnoClass(x.cno) : undefined)}>{x.used ? 'yes' : ''}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {phone && sorted.length > PHONE_ROWS && (
        <Button size="small" className={s.showAll} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${sorted.length}`}
        </Button>
      )}
    </div>
  );
}
