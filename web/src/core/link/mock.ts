// In-browser fake payload for UI work without hardware (dev builds only:
// open the app with ?mock). Simulated flight, random APs, and the
// Tests/vectors sessions as #1 and #2 (sealed to the test key: import
// Tests/vectors/v1_owner.svykey, passphrase "svy-test-passphrase").

import type { ApRow } from '../survey/aggregate';
import type { Config, GpsSkyRaw, RecState, Status } from '../api';
import type { Device, DeviceEvents, Reply } from './device';
import { jsonReply } from './device';
import { macStr, toHex } from '../crypto/bytes';
import { parseHeader } from '../crypto/session';
import { AUTH } from '../format';
import sessionUrl from '../../../../Tests/vectors/v1_session.svy?url';
import openUrl from '../../../../Tests/vectors/v1_open.svy?url';

export async function openMock(ev: DeviceEvents): Promise<Device> {
  const files = await Promise.all([sessionUrl, openUrl].map(async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer())));
  return new MockDevice(ev, files);
}

/** Auth mix of the fake APs. */
const MOCK_AUTH = [
  AUTH.OPEN, AUTH.WPA2_PSK, AUTH.WPA2_PSK, AUTH.WPA_WPA2_PSK, AUTH.WPA2_WPA3_PSK, AUTH.WEP, AUTH.WPA3_PSK,
];

class MockDevice implements Device {
  readonly kind = 'mock' as const;
  readonly full = true;
  readonly name = 'mock payload';
  private t0 = Date.now();
  private cfg: Config = { scan_mode: 'passive', dwell_ms: 120, channels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], adaptive: false, autostart: true };
  private key: { set: boolean; kid: string | null; pub: string | null } = { set: false, kid: null, pub: null };
  private scanRun = true;
  private rec: RecState = 'no_key';
  private recStart = 0;
  private seq = 0;
  private aps = new Map<string, ApRow & { seq: number }>();
  private track: [number, number, number, number][] = [];
  private sessions: { id: number; data: Uint8Array<ArrayBuffer>; open: boolean }[];
  private timer: ReturnType<typeof setInterval>;
  private home: [number, number] = [50.4501, 30.5234];

  constructor(private ev: DeviceEvents, files: Uint8Array<ArrayBuffer>[]) {
    this.sessions = [{ id: 1, data: files[0], open: false }, { id: 2, data: files[1], open: false }];
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  private pos(t: number): [number, number] {
    return [this.home[0] + 0.002 * Math.sin(t / 60), this.home[1] + 0.003 * Math.sin(t / 30)];
  }

  private tick(): void {
    const t = (Date.now() - this.t0) / 1000;
    const [la, lo] = this.pos(t);
    const now = Math.floor(Date.now() / 1000);
    this.track.push([la, lo, now, 1]);
    if (this.scanRun) {
      for (let i = 0; i < 3; i++) {
        const id = Math.floor(Math.random() * 120);
        const bssid = macStr(Uint8Array.of(id < 30 ? 0x02 : 0xa4, 0x5e, 0x60, 0, id >> 8, id & 255));
        const ap: [number, number] = [this.home[0] + 0.002 * Math.sin(id), this.home[1] + 0.003 * Math.cos(id * 1.7)];
        const d = Math.hypot((ap[0] - la) * 111000, (ap[1] - lo) * 71000);
        const rssi = Math.max(-95, Math.round(-35 - 20 * Math.log10(Math.max(d, 1)) + (Math.random() * 6 - 3)));
        const prev = this.aps.get(bssid);
        this.seq += 1;
        this.aps.set(bssid, {
          bssid, ssid: id % 9 === 0 ? '' : `Net-${id}${id % 7 === 0 ? ' Café' : ''}`, hidden: id % 9 === 0,
          ch: 1 + (id % 13), auth: MOCK_AUTH[id % MOCK_AUTH.length], cipher: 0x44, phy: 0x07,
          rssi: Math.max(prev?.rssi ?? -127, rssi), n: (prev?.n ?? 0) + 1, first: prev?.first ?? now, last: now,
          seq: this.seq, best: [ap[0] + 0.0001, ap[1]], est: ap,
        });
      }
    }
    this.ev.status(this.status());
    if (Math.random() < 0.2) this.ev.log(`I (${Date.now() - this.t0}) main: mock tick, ${this.aps.size} APs`);
  }

  private status(): Status {
    const t = (Date.now() - this.t0) / 1000;
    const [la, lo] = this.pos(t);
    const recording = this.rec === 'recording';
    return {
      fw: '0.1.0-mock', uptime_ms: Date.now() - this.t0, heap_free: 81234, psram_free: 7012345,
      gps: { status: 'fix', has_position: true, lat: la, lon: lo, alt_m: 120.5, sats: 11, hdop: 0.8, speed_kmh: 41.5,
        course_deg: 84.4, utc: new Date().toISOString().slice(0, 19) + 'Z', time_valid: true, sentences: Math.floor(t * 20), errors: Math.floor(t / 3), overflows: 0,
        err: { binary: Math.floor(t / 3), long: 0, checksum: 0, format: 0 }, last_bad: '' },
      scan: { run: this.scanRun, mode: this.cfg.scan_mode, channel: 1 + (Math.floor(t * 8) % 13), sweeps: Math.floor(t / 2),
        obs: this.seq, last_sweep_ms: 1980, errors: 0, overflow: 0 },
      survey: { aps: this.aps.size, seq: this.seq, capacity: 12288, dropped: 0, full: false },
      rec: { state: this.rec, session: recording ? 3 : 0, records: recording ? this.seq : 0,
        bytes: this.seq * 80, chunks: Math.floor(this.seq / 51), kid: this.key.kid,
        elapsed_s: recording ? Math.floor((Date.now() - this.recStart) / 1000) : 0 },
      storage: { total: 10354688, used: 2097152 },
      link: { usb: true, rx_frames: 0, rx_errors: 0 },
      ble: { on: true, connected: false },
    };
  }

  /** A fake sky: 18 satellites drifting slowly; 11 used (matches status.gps.sats). */
  private sky(): GpsSkyRaw {
    const t = (Date.now() - this.t0) / 1000;
    const list: [number, number, number][] = [
      [1, 3, 1], [1, 8, 1], [1, 14, 1], [1, 22, 1], [1, 27, 1], [1, 31, 1], [1, 46, 1],
      [3, 5, 7], [3, 12, 7], [3, 26, 7], [4, 19, 1], [4, 30, 1], [4, 42, 1],
      [2, 66, 1], [2, 75, 1], [2, 81, 1], [5, 2, 1], [3, 33, 7],
    ];
    const sats = list.map(([sys, prn, sig], i): GpsSkyRaw['sats'][number] => {
      const el = Math.round(8 + ((i * 37 + t / 20) % 80));
      const az = Math.round((i * 61 + t / 4) % 360);
      const cno = i % 6 === 5 ? 0 : Math.round(18 + el / 3 + 3 * Math.sin(t / 3 + i));
      return [sys, prn, sig, el, az, cno, i < 11 && cno > 0 ? 1 : 0];
    });
    return { seen: true, age_ms: 40, fix_mode: 3, pdop: 1.4, hdop: 0.8, vdop: 1.1, dropped: 0, sats };
  }

  async request(method: string, path: string, body?: unknown): Promise<Reply> {
    await new Promise((r) => setTimeout(r, 30));
    const url = new URL(path, 'http://x');
    const p = url.pathname;
    const b = (body ?? {}) as Record<string, unknown>;
    if (p === '/ping') return jsonReply(200, { ok: true });
    if (p === '/api/status') return jsonReply(200, this.status());
    if (p === '/api/gps/sky') return jsonReply(200, this.sky());
    if (p === '/api/live/aps') {
      const since = Number(url.searchParams.get('since') ?? 0);
      const list = [...this.aps.values()].filter((a) => a.seq > since).sort((x, y) => x.seq - y.seq);
      const page = list.slice(0, 200);
      return jsonReply(200, { seq: this.seq, next: page.at(-1)?.seq ?? since, more: list.length > 200, aps: page });
    }
    if (p === '/api/live/track') {
      const since = Number(url.searchParams.get('since') ?? 0);
      const pts = this.track.slice(since, since + 600);
      return jsonReply(200, { seq: since + pts.length, pts });
    }
    if (p === '/api/sessions' && method === 'GET') {
      return jsonReply(200, {
        sessions: this.sessions.map((s) => {
          const h = (() => { try { return parseHeader(s.data); } catch { return null; } })();
          return { id: s.id, bytes: s.data.length, open: s.open, created: h?.createdUnix ?? 0, kid: h ? toHex(h.keyId) : null };
        }),
      });
    }
    const sm = p.match(/^\/api\/sessions\/(\d+)$/);
    if (sm) {
      const s = this.sessions.find((x) => x.id === Number(sm[1]));
      if (!s) return jsonReply(404, { error: 'not_found', detail: 'no such session' });
      if (method === 'DELETE') {
        this.sessions.splice(this.sessions.indexOf(s), 1);
        return jsonReply(200, { ok: true });
      }
      return { status: 200, binary: true, data: s.data };
    }
    if (p === '/api/scan') { this.scanRun = b.run === true; return jsonReply(200, { ok: true }); }
    if (p === '/api/record') {
      this.rec = b.run === true ? (this.key.set ? 'recording' : 'no_key') : 'off';
      if (this.rec === 'recording') this.recStart = Date.now();
      return jsonReply(200, { ok: true });
    }
    if (p === '/api/mark') return this.rec === 'recording' ? jsonReply(200, { ok: true }) : jsonReply(409, { error: 'busy', detail: 'not recording' });
    if (p === '/api/survey/clear') { this.aps.clear(); return jsonReply(200, { ok: true }); }
    if (p === '/api/config' && method === 'GET') return jsonReply(200, this.cfg);
    if (p === '/api/config' && method === 'POST') {
      const { ble_passkey: _ignored, ...rest } = b;
      Object.assign(this.cfg, rest);
      return jsonReply(200, { ok: true });
    }
    if (p === '/api/key' && method === 'GET') return jsonReply(200, this.key);
    if (p === '/api/key' && method === 'POST') {
      const pub = typeof b.pub === 'string' ? b.pub : '';
      const raw = Uint8Array.from(atob(pub), (c) => c.charCodeAt(0));
      if (raw.length !== 65) return jsonReply(400, { error: 'bad_request', detail: 'pub: base64 of 65-byte SEC1 key' });
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
      this.key = { set: true, kid: toHex(digest.slice(0, 8)), pub };
      if (this.rec === 'no_key') { this.rec = 'recording'; this.recStart = Date.now(); }
      return jsonReply(200, this.key);
    }
    return jsonReply(404, { error: 'not_found', detail: p });
  }

  async close(): Promise<void> {
    clearInterval(this.timer);
    this.ev.closed('disconnected');
  }
}
