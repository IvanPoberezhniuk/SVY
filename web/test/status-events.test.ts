// Status timeline and GPS hints (src/core/status-events.ts).

import { describe, expect, it } from 'vitest';

import type { Status } from '@/core/api';
import { formatAccuracy, gpsHint, hdopAccuracyM, hdopQuality, nmeaRate, statusEvents } from '@/core/status-events';
import { gpsView, storageView } from '@/features/hud/hud-model';

function status(over: { gps?: Partial<Status['gps']>; uptime_ms?: number; scanRun?: boolean; rec?: Status['rec']['state'] } = {}): Status {
  return {
    fw: 't', uptime_ms: over.uptime_ms ?? 10_000, heap_free: 0, psram_free: 0,
    gps: {
      status: 'no_fix', has_position: false, lat: 0, lon: 0, alt_m: 0, sats: 0, hdop: null, speed_kmh: 0, course_deg: 0,
      utc: null, time_valid: false, sentences: 100, errors: 0, overflows: 0, ...over.gps,
    },
    scan: { run: over.scanRun ?? true, mode: 'passive', channel: 1, sweeps: 0, obs: 0, last_sweep_ms: 0, errors: 0, overflow: 0 },
    survey: { aps: 0, seq: 0, capacity: 100, dropped: 0, full: false },
    rec: { state: over.rec ?? 'off', session: 3, records: 0, bytes: 0, chunks: 0, kid: null },
    storage: { total: 100, used: 0 },
    link: { usb: true, rx_frames: 0, rx_errors: 0 },
    ble: { on: true, connected: false },
  };
}

describe('statusEvents', () => {
  it('summarises the first status', () => {
    const ev = statusEvents(null, status());
    expect(ev).toHaveLength(1);
    expect(ev[0]?.text).toContain('GPS no fix');
  });

  it('reports GPS fix, satellites, time and position changes', () => {
    const a = status({ gps: { sats: 2 } });
    const b = status({ gps: { status: 'fix', sats: 5, time_valid: true, utc: '2026-12-17T10:00:00Z', has_position: true, lat: 50, lon: 30 } });
    const texts = statusEvents(a, b).map((e) => e.text);
    expect(texts).toEqual([
      'GPS no fix -> fix',
      'satellites 2 -> 5',
      'GPS time valid (2026-12-17T10:00:00Z)',
      'first position 50.00000, 30.00000',
    ]);
  });

  it('detects a reboot, scanner and recording changes', () => {
    const texts = statusEvents(status({ uptime_ms: 9000, rec: 'no_time' }), status({ uptime_ms: 500, scanRun: false, rec: 'recording' }))
      .map((e) => e.text);
    expect(texts).toContain('device rebooted (uptime went back)');
    expect(texts).toContain('scanner stopped');
    expect(texts).toContain('recording no_time -> recording (session #3)');
  });

  it('is quiet when nothing changed', () => {
    expect(statusEvents(status(), status())).toEqual([]);
  });
});

describe('GPS helpers', () => {
  it('computes the NMEA rate', () => {
    expect(nmeaRate(null, status(), 1000)).toBeNull();
    expect(nmeaRate(status({ gps: { sentences: 100 } }), status({ gps: { sentences: 108 } }), 1000)).toBe(8);
  });

  it('grades HDOP', () => {
    expect(hdopQuality(null).label).toBe('unknown');
    expect(hdopQuality(0.9).label).toBe('excellent');
    expect(hdopQuality(3).label).toBe('moderate');
    expect(hdopQuality(25).label).toBe('poor');
  });

  it('estimates and formats accuracy from HDOP', () => {
    expect(hdopAccuracyM(null)).toBeNull();
    expect(formatAccuracy(hdopAccuracyM(0.8) ?? 0)).toBe('±2 m');
    expect(formatAccuracy(hdopAccuracyM(7.9) ?? 0)).toBe('±20 m');
    expect(formatAccuracy(0.2)).toBe('±1 m');
    expect(formatAccuracy(250)).toBe('>±100 m');
  });

  it('labels the HUD GPS cell only when there is no fix', () => {
    const fix = gpsView(status({ gps: { status: 'fix', sats: 8, hdop: 7.9 } }));
    expect(fix.label).toBe('');
    expect(fix.sats).toBe('8 sats');
    expect(fix.acc).toEqual({ text: '±20 m', tone: 'caution' });
    expect(fix.title).toContain('HDOP 7.9 (fair)');
    const noFix = gpsView(status({ gps: { sats: 1, hdop: 3 } }));
    expect(noFix.label).toBe('NO FIX');
    expect(noFix.sats).toBe('1 sat');
    expect(noFix.acc).toBeNull();
  });

  it('shows free storage in bytes over USB and percent over BLE', () => {
    const usb = storageView({ ...status(), storage: { total: 10 * 1024 * 1024, used: 2 * 1024 * 1024 } });
    expect(usb).toMatchObject({ pct: 20, tone: null, main: '8.00 MB free', sub: 'of 10.00 MB' });
    const ble = storageView({ ...status(), partial: true, storage: { total: 100, used: 98 } });
    expect(ble).toMatchObject({ pct: 98, tone: 'err', main: '2% free' });
  });

  it('hints at the likely GPS problem', () => {
    expect(gpsHint(status({ gps: { status: 'not_present', sentences: 0 } }), null).tone).toBe('err');
    expect(gpsHint(status(), 0).text).toMatch(/stopped/);
    expect(gpsHint(status(), 8).text).toMatch(/no satellites/i);
    expect(gpsHint(status({ gps: { sats: 3 } }), 8).text).toMatch(/3 satellite/);
    expect(gpsHint(status({ gps: { status: 'fix', sats: 9, hdop: 0.9 } }), 8).text).toBe('Good fix.');
  });
});

describe('NMEA error events', () => {
  it('logs the first error and bursts, not every stray line', () => {
    const at = (errors: number): Status => status({ gps: { errors } });
    expect(statusEvents(at(0), at(1)).map((e) => e.text)).toEqual(['NMEA checksum/parse errors +1 (total 1)']);
    expect(statusEvents(at(5), at(7))).toEqual([]);
    expect(statusEvents(at(5), at(20))).toHaveLength(1);
  });
});

describe('NMEA error reasons', () => {
  const at = (binary: number, checksum: number, format: number, lastBad = ''): Status =>
    status({ gps: { errors: binary + checksum + format, err: { binary, long: 0, checksum, format }, last_bad: lastBad } });

  it('ignores lines cut by UBX binary', () => {
    expect(statusEvents(at(5, 0, 0), at(40, 0, 0))).toEqual([]);
  });

  it('reports bad checksums and rejected sentences with the culprit', () => {
    expect(statusEvents(at(0, 0, 0), at(0, 1, 0)).map((e) => e.text)).toEqual(['NMEA checksum errors +1 (total 1)']);
    expect(statusEvents(at(0, 0, 0), at(0, 0, 2, 'GPGSV,1,1,01,10,50')).map((e) => e.text))
      .toEqual(['NMEA sentences rejected +2, last: GPGSV,1,1,01,10,50']);
  });
});
