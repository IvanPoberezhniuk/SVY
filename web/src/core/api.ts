// Typed client for docs/api.md over the current link (src/link): USB
// (Web Serial) for everything, BLE for status/control only.

import type { ApRow } from './survey/aggregate';
import { device } from './link/connection';
import type { RequestOptions } from './link/device';

export type GpsStatus = 'not_present' | 'no_fix' | 'fix' | 'stale';
export type RecState = 'off' | 'recording' | 'no_key' | 'no_time' | 'full' | 'error';
type ScanMode = 'passive' | 'active';

export interface Status {
  fw: string;
  uptime_ms: number;
  heap_free: number;
  psram_free: number;
  gps: {
    status: GpsStatus; has_position: boolean; lat: number; lon: number; alt_m: number;
    sats: number; hdop: number | null; speed_kmh: number; course_deg: number;
    utc: string | null; time_valid: boolean; sentences: number; errors: number; overflows: number;
    /** Rejected lines by reason (firmware 2026-12-17+; absent before and over BLE). */
    err?: { binary: number; long: number; checksum: number; format: number };
    /** Start of the last sentence whose fields were rejected (err.format). */
    last_bad?: string;
  };
  scan: {
    run: boolean; mode: ScanMode; channel: number; sweeps: number; obs: number;
    last_sweep_ms: number; errors: number; overflow: number;
  };
  survey: { aps: number; seq: number; capacity: number; dropped: number; full: boolean };
  rec: {
    state: RecState; session: number; records: number; bytes: number; chunks: number; kid: string | null;
    /** Seconds since the open session started; 0 when not recording. USB only (not in the BLE status). */
    elapsed_s?: number;
    /** Records lost since boot to a full writer queue; should stay 0. USB only. */
    dropped?: number;
  };
  storage: { total: number; used: number };
  link: { usb: boolean; rx_frames: number; rx_errors: number };
  ble: { on: boolean; connected: boolean };
  /** Stored core dump summary (USB only). bt/pc are hex strings. */
  crash?: {
    stored: boolean; this_boot: boolean; task?: string; pc?: string; cause?: number; vaddr?: string;
    bt?: string[]; bt_corrupted?: boolean;
  };
  /** Set when the status came over BLE: only the 20-byte subset is real. */
  partial?: boolean;
}

/** GET /api/gps/sky (USB only). Each satellite is
 *  [system, prn, signal, elevation|null, azimuth|null, cno_dbhz, used 0|1]; see core/gnss.ts. */
export interface GpsSkyRaw {
  seen: boolean;
  age_ms: number | null;
  fix_mode: number;
  pdop: number | null;
  hdop: number | null;
  vdop: number | null;
  dropped: number;
  sats: [number, number, number, number | null, number | null, number, number][];
}

export interface LiveApsPage { seq: number; next: number; more: boolean; aps: (ApRow & { seq: number })[] }
export interface TrackPage { seq: number; pts: [number, number, number, number][] }
export interface SessionInfo {
  id: number;
  bytes: number;
  open: boolean;
  /** From the file header (newer firmware): UTC seconds, 0 = no GPS time yet. */
  created?: number;
  /** Owner key id the file is sealed to (16 hex); null if the header is unreadable. */
  kid?: string | null;
}

export interface Config {
  scan_mode: ScanMode;
  dwell_ms: number;
  channels: number[];
  /** Scan busy channels more often (newer firmware; absent before). */
  adaptive?: boolean;
  autostart: boolean;
}

export type ConfigUpdate = Partial<Config> & { ble_passkey?: number };

export interface KeyInfo { set: boolean; kid: string | null; pub: string | null }

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, detail: string) {
    super(detail || code);
  }
}

const dec = new TextDecoder();

async function raw(method: string, path: string, body?: unknown, opts?: RequestOptions) {
  const d = device();
  if (d === null) throw new ApiError(0, 'offline', 'not connected: connect over USB or Bluetooth');
  let r;
  try {
    r = await d.request(method, path, body, opts);
  } catch (e) {
    throw new ApiError(0, 'offline', e instanceof Error ? e.message : String(e));
  }
  if (r.status >= 400) {
    let code = `http_${r.status}`;
    let detail = '';
    try {
      const e = JSON.parse(dec.decode(r.data)) as { error?: string; detail?: string };
      code = e.error ?? code;
      detail = e.detail ?? '';
    } catch {
      /* not JSON */
    }
    throw new ApiError(r.status, code, detail);
  }
  return r;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await raw(method, path, body);
  return JSON.parse(dec.decode(r.data)) as T;
}

export const api = {
  status: () => call<Status>('GET', '/api/status'),
  gpsSky: () => call<GpsSkyRaw>('GET', '/api/gps/sky'),
  liveAps: (since: number, limit = 200) => call<LiveApsPage>('GET', `/api/live/aps?since=${since}&limit=${limit}`),
  liveTrack: (since: number) => call<TrackPage>('GET', `/api/live/track?since=${since}`),
  sessions: () => call<{ sessions: SessionInfo[] }>('GET', '/api/sessions'),
  /** Sealed file bytes. ~91 KB/s over USB: the timeout grows with the size. */
  async sessionBytes(id: number, bytes = 0, opts: Omit<RequestOptions, 'timeoutMs'> = {}): Promise<Uint8Array<ArrayBuffer>> {
    return (await raw('GET', `/api/sessions/${id}`, undefined, { ...opts, timeoutMs: 30000 + Math.ceil(bytes / 65536) * 1000 })).data;
  },
  deleteSession: (id: number) => call<{ ok: boolean }>('DELETE', `/api/sessions/${id}`),
  scan: (run: boolean) => call<{ ok: boolean }>('POST', '/api/scan', { run }),
  record: (run: boolean) => call<{ ok: boolean }>('POST', '/api/record', { run }),
  mark: () => call<{ ok: boolean }>('POST', '/api/mark', {}),
  surveyClear: () => call<{ ok: boolean }>('POST', '/api/survey/clear', {}),
  config: () => call<Config>('GET', '/api/config'),
  setConfig: (c: ConfigUpdate) => call<{ ok: boolean }>('POST', '/api/config', c),
  key: () => call<KeyInfo>('GET', '/api/key'),
  setKey: (pubB64: string) => call<KeyInfo>('POST', '/api/key', { pub: pubB64 }),
};

/** Connection state shown in the HUD. */
export type Link = 'usb' | 'ble' | 'mock' | 'connecting' | 'down';
