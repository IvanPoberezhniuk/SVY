import { describe, expect, it } from 'vitest';

import { statusWatch } from '@/app/status-toasts';
import type { GpsStatus, RecState, Status } from '@/core/api';

function status(gps: GpsStatus, rec: RecState, over: { uptime?: number; full?: boolean; partial?: boolean } = {}): Status {
  return {
    uptime_ms: over.uptime ?? 10_000, partial: over.partial,
    gps: { status: gps }, rec: { state: rec }, survey: { full: over.full ?? false },
  } as Status;
}

/** Texts shown for each status of a run, the baseline left out. */
const run = (...all: (Status | null)[]): string[][] => all.map(statusWatch()).slice(1).map((l) => l.map((t) => t.text));

describe('status toasts', () => {
  it('takes the first status of a connection as the baseline', () => {
    expect(run(null, status('stale', 'full', { full: true }))).toEqual([[]]);
    expect(run(status('fix', 'recording'), null, status('stale', 'full'))).toEqual([[], []]);
  });

  it('reports a recording that ended by itself, once, but not a stop', () => {
    expect(run(status('fix', 'recording'), status('fix', 'full'), status('fix', 'full'))).toEqual([['recording stopped: storage full'], []]);
    expect(run(status('fix', 'recording'), status('fix', 'off'))).toEqual([[]]);
    expect(run(status('fix', 'off'), status('fix', 'full'))).toEqual([[]]);
  });

  it('reports a fix lost while recording, and its return', () => {
    expect(run(status('fix', 'recording'), status('stale', 'recording'), status('no_fix', 'recording'), status('fix', 'recording')))
      .toEqual([['GPS fix lost while recording'], [], ['GPS fix is back']]);
    // Not recording, or a first fix: no news.
    expect(run(status('fix', 'off'), status('stale', 'off'), status('fix', 'off'))).toEqual([[], []]);
    expect(run(status('no_fix', 'recording'), status('fix', 'recording'))).toEqual([[]]);
  });

  it('reports a reboot alone, and never from a BLE status', () => {
    expect(run(status('fix', 'recording'), status('no_fix', 'no_time', { uptime: 500 }))).toEqual([['payload rebooted while recording']]);
    expect(run(status('fix', 'off'), status('fix', 'off', { uptime: 500 }))).toEqual([['payload rebooted']]);
    expect(run(status('fix', 'off'), status('fix', 'off', { uptime: 0, partial: true }))).toEqual([[]]);
  });

  it('reports the AP table filling up', () => {
    expect(run(status('fix', 'off'), status('fix', 'off', { full: true }), status('fix', 'off', { full: true }))).toEqual([['AP table full'], []]);
  });
});
