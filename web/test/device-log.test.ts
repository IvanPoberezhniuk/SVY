import { describe, expect, it } from 'vitest';

import { alignLines } from '@/features/status/device-log-card/device-log-card.helpers';

describe('alignLines', () => {
  it('lines up the uptime and the status values', () => {
    expect(alignLines([
      'I (5017) link: host attached',
      'I (91827) main: gps fix sats 9 | scan on ch 7 sweeps 56 obs 177 | aps 10 | rec full sess 0 recs 0',
      'I (103407) main: gps no_fix sats 10 | scan off ch 11 sweeps 163 obs 97 | aps 9 | rec recording sess 1 recs 12',
    ])).toEqual([
      'I (  5017) link: host attached',
      'I ( 91827) main: gps fix    sats  9 | scan on  ch  7 sweeps  56 obs 177 | aps 10 | rec full      sess 0 recs  0',
      'I (103407) main: gps no_fix sats 10 | scan off ch 11 sweeps 163 obs  97 | aps  9 | rec recording sess 1 recs 12',
    ]);
  });

  it('leaves other text alone', () => {
    const lines = ['', 'Backtrace: 0x4200 0x42', 'W (12) scan: ch 4  busy'];
    expect(alignLines(lines)).toEqual(lines);
  });
});
