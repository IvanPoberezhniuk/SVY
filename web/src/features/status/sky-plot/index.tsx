// Polar sky plot: centre = straight up (90°), outer ring = horizon (0°),
// north up, east right. Filled dot = used in the fix, ring = tracked but not
// used, faint = in view (from the almanac) but no signal. Changes between two
// skies (signal, place, coming and going) fade and glide instead of blinking.

import { useState } from 'react';

import type { Sat } from '@/core/gnss';
import { cx } from '@/shared/lib/cx';

import { cnoClass } from '../sky-style';
import s from '../sky.module.css';

import { PAD, R } from './sky-plot.constants';
import { mergeSky, xy } from './sky-plot.helpers';

export function SkyPlot({ sats }: { sats: Sat[] }) {
  const [plot, setPlot] = useState(() => ({ sats, all: mergeSky([], sats) }));
  if (plot.sats !== sats) setPlot({ sats, all: mergeSky(plot.all, sats) });
  const v = R + PAD;
  return (
    <svg className={s.plot} viewBox={`${-v} ${-v} ${2 * v} ${2 * v}`} role="img" aria-label="sky plot of satellites in view">
      {[90, 60, 30].map((el) => <circle key={el} className={s.ring} r={(R * el) / 90} />)}
      <line className={s.ring} x1={-R} y1={0} x2={R} y2={0} />
      <line className={s.ring} x1={0} y1={-R} x2={0} y2={R} />
      <text className={s.axis} x={0} y={-R - 4} textAnchor="middle">N</text>
      <text className={s.axis} x={R + 4} y={4} textAnchor="start">E</text>
      <text className={s.axis} x={0} y={R + 12} textAnchor="middle">S</text>
      <text className={s.axis} x={-R - 4} y={4} textAnchor="end">W</text>
      <text className={s.elev} x={3} y={(-R * 60) / 90 + 9}>30°</text>
      <text className={s.elev} x={3} y={(-R * 30) / 90 + 9}>60°</text>
      {plot.all.map(({ sat: x, gone }) => {
        const [cx0, cy0] = xy(x.elevation ?? 0, x.azimuth ?? 0);
        return (
          <g key={x.id} className={cx(s.sat, cnoClass(x.cno), x.cno === 0 && s.faint, gone && s.gone)} aria-hidden={gone}
            style={{ transform: `translate(${cx0}px, ${cy0}px)` }}>
            <title>{`${x.system} ${x.prn}${x.signal ? ` ${x.signal}` : ''}: ${x.cno > 0 ? `${x.cno} dB-Hz` : 'no signal'}, el ${x.elevation}°, az ${x.azimuth}°${x.used ? ', used' : ''}`}</title>
            <circle r={6} className={cx(s.dot, !x.used && s.notUsed)} />
            <text y={-8} textAnchor="middle" className={s.label}>{`${x.letter}${x.prn}`}</text>
          </g>
        );
      })}
    </svg>
  );
}
