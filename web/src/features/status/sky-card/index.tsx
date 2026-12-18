// Satellites the GPS module reports (GSV: in view + signal, GSA: used in the
// fix), as a sky plot, per-constellation counts and a signal table.

import { useMemo, useState } from 'react';

import { countBySystem, FIX_MODE, type Sat, type Sky } from '@/core/gnss';
import { cx } from '@/shared/lib/cx';
import { useLink } from '@/store';
import {
  Card, CardSkeleton, KeyValue, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Text, type KvItem,
} from '@/shared/ui';

import { SkyPlot } from '../sky-plot';
import { cnoClass, cnoTone } from '../sky-style';
import s from '../sky.module.css';
import { useSky } from '../hooks/use-sky';

const dop = (v: number | null): string => (v === null || v >= 99 ? '—' : v.toFixed(2));

export function SkyCard({ active }: { active: boolean }) {
  const st = useSky(active);
  const { link } = useLink();
  const waiting = st.kind === 'loading' || (st.kind === 'usb_only' && link === 'connecting');
  // Height depends on the layout (list below or beside the plot): see .cardSkeleton.
  if (waiting) return <CardSkeleton className={s.cardSkeleton} />;
  return (
    <Card title="Satellites" actions={st.kind === 'ok' && st.sky.seen ? <UsedCount sky={st.sky} /> : undefined}>
      {st.kind === 'usb_only' && <Text as="p" tone="muted">The satellite list comes over USB only.</Text>}
      {st.kind === 'unsupported' && (
        <Text as="p" tone="caution">This firmware does not report satellites (no /api/gps/sky). Flash the current firmware.</Text>
      )}
      {st.kind === 'error' && <Text as="p" tone="err">{st.message}</Text>}
      {st.kind === 'ok' && <SkyBody sky={st.sky} />}
    </Card>
  );
}

const countTracked = (sky: Sky) => sky.sats.filter((x) => x.cno > 0).length;
const countUsed = (sky: Sky) => sky.sats.filter((x) => x.used).length;

/** "used/received" beside the title. */
function UsedCount({ sky }: { sky: Sky }) {
  const tracked = countTracked(sky);
  const used = countUsed(sky);
  return (
    <Text tone={skyHintTone(tracked, used)} className={s.count} title={`using ${used} of ${tracked} received satellites`}>
      {used}/{tracked}
    </Text>
  );
}

function SkyBody({ sky }: { sky: Sky }) {
  if (!sky.seen) {
    return (
      <Text as="p" tone="warn">
        No GSV/GSA sentences from the GPS yet. If NMEA is arriving, the module may have them switched off.
      </Text>
    );
  }
  const tracked = countTracked(sky);
  const used = countUsed(sky);
  const best = sky.sats.reduce((m, x) => Math.max(m, x.cno), 0);
  const stale = sky.ageMs !== null && sky.ageMs > 3000;
  const items: KvItem[] = [
    {
      k: 'In view / tracked / used',
      v: `${sky.sats.length} / ${tracked} / ${used}`,
      tone: used >= 4 ? 'ok' : tracked > 0 ? 'warn' : 'err',
    },
    { k: 'Strongest signal', v: best > 0 ? `${best} dB-Hz` : 'none', tone: cnoTone(best) },
    { k: 'Fix mode', v: FIX_MODE[sky.fixMode] ?? String(sky.fixMode), tone: sky.fixMode === 3 ? 'ok' : sky.fixMode === 2 ? 'warn' : 'caution' },
    { k: 'PDOP / HDOP / VDOP', v: `${dop(sky.pdop)} / ${dop(sky.hdop)} / ${dop(sky.vdop)}` },
  ];
  if (stale) items.push({ k: 'Updated', v: `${((sky.ageMs ?? 0) / 1000).toFixed(0)} s ago`, tone: 'caution' });
  if (sky.dropped > 0) items.push({ k: 'Not shown', v: `${sky.dropped} (table full)`, tone: 'caution' });

  return (
    <>
      <div className={s.layout}>
        <div className={cx(s.panel, s.top)}>
          <SkyPlot sats={sky.sats} />
          <div className={s.side}>
            <KeyValue items={items} wrap="normal" />
            <table className={s.systems}>
              <thead><tr><th>System</th><th>view</th><th>trk</th><th>used</th></tr></thead>
              <tbody>
                {countBySystem(sky.sats).map((c) => (
                  <tr key={c.system}><td>{c.system}</td><td>{c.inView}</td><td>{c.tracked}</td><td>{c.used}</td></tr>
                ))}
              </tbody>
            </table>
            <Text as="p" tone="muted" className={s.legend}>
              Dot: filled = used in fix, ring = tracked. Colour: green ≥ 35, yellow ≥ 25, orange &lt; 25 dB-Hz, grey = no signal.
            </Text>
          </div>
        </div>
        {sky.sats.length > 0 && <SatTable sats={sky.sats} />}
      </div>
    </>
  );
}

type SatKey = 'sat' | 'system' | 'signal' | 'elevation' | 'azimuth' | 'cno' | 'used';
const SAT_COLUMNS: { key: SatKey; label: string; left?: boolean; num?: boolean }[] = [
  { key: 'sat', label: 'Sat', left: true },
  { key: 'system', label: 'System', left: true },
  { key: 'signal', label: 'Signal', left: true },
  { key: 'elevation', label: 'Elev', num: true },
  { key: 'azimuth', label: 'Az', num: true },
];

/** Compare for an ascending sort; a missing elevation/azimuth always sorts last. */
function satCompare(key: SatKey, a: Sat, b: Sat): number {
  switch (key) {
    case 'sat': return a.letter.localeCompare(b.letter) || a.prn - b.prn;
    case 'system': return a.system.localeCompare(b.system);
    case 'signal': return a.signal.localeCompare(b.signal);
    case 'cno': return a.cno - b.cno;
    case 'used': return Number(a.used) - Number(b.used);
    case 'elevation':
    case 'azimuth': return (a[key] ?? -1) - (b[key] ?? -1);
  }
}

function SatTable({ sats }: { sats: Sat[] }) {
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

const skyHintTone = (tracked: number, used: number) => (used >= 4 ? 'ok' : tracked > 0 ? 'warn' : 'err') as 'ok' | 'warn' | 'err';
