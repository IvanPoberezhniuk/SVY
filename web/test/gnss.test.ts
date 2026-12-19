// Satellite list decoding (src/core/gnss.ts) for GET /api/gps/sky.

import { describe, expect, it } from 'vitest';

import type { GpsSkyRaw } from '@/core/api';
import { cnoGrade, countBySystem, decodeSky } from '@/core/gnss';
import { mergeSky } from '@/features/status/sky-plot/sky-plot.helpers';

const RAW: GpsSkyRaw = {
  seen: true, age_ms: 80, fix_mode: 3, pdop: 1.94, hdop: 1.02, vdop: 1.65, dropped: 0,
  sats: [
    [3, 5, 7, 40, 120, 31, 1],
    [1, 22, 1, 42, 67, 42, 1],
    [1, 44, 1, 30, 200, 0, 0],
    [2, 65, 1, null, null, 0, 0],
    [1, 3, 1, 3, 111, 18, 0],
  ],
};

describe('decodeSky', () => {
  it('names systems and signals, flags SBAS, sorts GPS first', () => {
    const sky = decodeSky(RAW);
    expect(sky.sats.map((x) => `${x.letter}${x.prn}`)).toEqual(['G3', 'G22', 'E5', 'R65', 'S44']);
    const e5 = sky.sats.find((x) => x.prn === 5);
    expect(e5).toMatchObject({ system: 'Galileo', signal: 'E1', used: true, cno: 31 });
    expect(sky.sats.find((x) => x.prn === 65)).toMatchObject({ system: 'GLONASS', elevation: null, azimuth: null });
    expect(sky.sats.find((x) => x.prn === 44)?.system).toBe('SBAS');
  });

  it('keeps one row per satellite and signal (the last copy)', () => {
    const sky = decodeSky({ ...RAW, sats: [[1, 13, 1, null, null, 11, 0], [1, 13, 1, 20, 90, 14, 0], [1, 13, 0, null, null, 9, 0]] });
    expect(sky.sats.map((x) => [x.key, x.cno])).toEqual([['1-13-0', 9], ['1-13-1', 14]]);
  });

  it('keeps the id of a satellite that loses its signal, unique within a sky', () => {
    const ids = (sats: GpsSkyRaw['sats']) => decodeSky({ ...RAW, sats }).sats.map((x) => x.id);
    expect(ids([[1, 13, 1, 20, 90, 14, 0]])).toEqual(ids([[1, 13, 0, 20, 90, 0, 0]]));
    expect(ids([[1, 13, 1, 20, 90, 14, 0], [1, 13, 5, 20, 90, 14, 0]])).toEqual(['1-13', '1-13#2']);
  });

  it('counts in view / tracked / used per system', () => {
    expect(countBySystem(decodeSky(RAW).sats)).toEqual([
      { system: 'GPS', inView: 2, tracked: 2, used: 1 },
      { system: 'Galileo', inView: 1, tracked: 1, used: 1 },
      { system: 'GLONASS', inView: 1, tracked: 0, used: 0 },
      { system: 'SBAS', inView: 1, tracked: 0, used: 0 },
    ]);
  });

  it('grades C/N0', () => {
    expect([0, 18, 25, 35, 48].map(cnoGrade)).toEqual(['none', 'weak', 'ok', 'strong', 'strong']);
  });
});

describe('mergeSky', () => {
  const sky = (sats: GpsSkyRaw['sats']) => decodeSky({ ...RAW, sats }).sats;
  const brief = (all: ReturnType<typeof mergeSky>) => all.map((p) => [p.sat.id, p.gone]);

  it('keeps the order, marks missing satellites gone and brings them back', () => {
    const a = mergeSky([], sky([[1, 3, 1, 10, 10, 30, 1], [1, 9, 1, 20, 20, 30, 1], [1, 12, 1, null, null, 0, 0]]));
    expect(brief(a)).toEqual([['1-3', false], ['1-9', false]]);
    const b = mergeSky(a, sky([[1, 1, 1, 5, 5, 20, 0], [1, 9, 0, 20, 20, 0, 0]]));
    expect(brief(b)).toEqual([['1-3', true], ['1-9', false], ['1-1', false]]);
    expect(brief(mergeSky(b, sky([[1, 3, 1, 10, 10, 30, 1]])))).toEqual([['1-3', false], ['1-9', true], ['1-1', true]]);
  });
});
