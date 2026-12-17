// Live state: the connection, latest status, the AP table (by BSSID), the
// track and recent device log lines. Over USB the table and track are pulled
// by sequence number (docs/api.md); over BLE the table fills from the AP
// feed notifications (docs/ble-gatt.md) and there is no track.

import type { ApRow } from '@/core/survey/aggregate';
import { api, type Link, type Status } from '@/core/api';
import * as conn from '@/core/link/connection';
import type { Device, LinkKind } from '@/core/link/device';

export type TrackPt = [number, number, number, number]; // lat, lon, unix_s, fix

export type Topic = 'status' | 'aps' | 'track' | 'link' | 'log';

const LOG_KEEP = 300;

export class Store {
  status: Status | null = null;
  link: Link = 'down';
  linkError = '';
  deviceName = '';
  log: string[] = [];
  aps = new Map<string, ApRow>();
  track: TrackPt[] = [];
  private apSeq = 0;
  private trackSeq = 0;
  private syncing = false;
  private lastTrackPoll = 0;
  private listeners = new Map<Topic, Set<() => void>>();
  /** Bumped on every emit; React hooks use it as the snapshot. */
  private revs: Record<Topic, number> = { status: 0, aps: 0, track: 0, link: 0, log: 0 };

  rev(topic: Topic): number {
    return this.revs[topic];
  }

  on(topic: Topic, fn: () => void): () => void {
    let set = this.listeners.get(topic);
    if (set === undefined) this.listeners.set(topic, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }

  private emit(topic: Topic): void {
    this.revs[topic]++;
    this.listeners.get(topic)?.forEach((fn) => fn());
  }

  setLink(l: Link, error = ''): void {
    if (l !== this.link || error !== this.linkError) {
      this.link = l;
      this.linkError = error;
      this.emit('link');
    }
  }

  /** Must run from a user gesture (the browser shows its device picker). */
  async connect(kind: LinkKind): Promise<void> {
    this.setLink('connecting');
    let dev: Device | null = null;
    try {
      dev = await conn.open(kind, {
        status: (s) => this.setStatus(s),
        ap: (row) => this.upsertAp(row),
        log: (line) => this.addLog(line),
        closed: (reason) => {
          if (dev) conn.forget(dev);
          this.setLink('down', reason === 'disconnected' ? '' : reason);
        },
      });
      this.deviceName = dev.name;
      this.reset();
      this.setLink(kind);
      if (dev.full) this.setStatus(await api.status());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Closing the picker is not an error worth showing.
      this.setLink('down', /cancel|no port selected|User cancelled/i.test(msg) ? '' : msg);
      throw e;
    }
  }

  async disconnect(): Promise<void> {
    await conn.close();
    this.setLink('down');
  }

  /** The current link carries the whole API (USB or mock). */
  get full(): boolean {
    return conn.device()?.full ?? false;
  }

  private reset(): void {
    this.aps.clear();
    this.track = [];
    this.apSeq = 0;
    this.trackSeq = 0;
    this.emit('aps');
    this.emit('track');
  }

  private upsertAp(row: ApRow): void {
    this.aps.set(row.bssid, row);
    this.emitApsSoon();
  }

  private apsTimer: ReturnType<typeof setTimeout> | undefined;
  /** BLE delivers up to ~60 APs/s: redraw at most 4 times a second. */
  private emitApsSoon(): void {
    if (this.apsTimer !== undefined) return;
    this.apsTimer = setTimeout(() => {
      this.apsTimer = undefined;
      this.emit('aps');
    }, 250);
  }

  private addLog(line: string): void {
    this.log.push(line);
    if (this.log.length > LOG_KEEP) this.log.splice(0, this.log.length - LOG_KEEP);
    this.emit('log');
  }

  setStatus(s: Status): void {
    this.status = s;
    this.emit('status');
    void this.sync(s);
  }

  /** Pulls changed APs and new track points; called on every status. */
  private async sync(s: Status): Promise<void> {
    if (this.syncing || !this.full) return;
    this.syncing = true;
    try {
      // Device rebooted (seq went back) or the table was cleared (fewer APs
      // than we hold): start over.
      if (s.survey.seq < this.apSeq || s.survey.aps < this.aps.size) {
        this.aps.clear();
        this.apSeq = 0;
        this.emit('aps');
      }
      if (s.survey.seq > this.apSeq) {
        let since = this.apSeq;
        for (let guard = 0; guard < 100; guard++) {
          const page = await api.liveAps(since);
          for (const ap of page.aps) this.aps.set(ap.bssid, ap);
          if (!page.more) {
            this.apSeq = page.seq;
            break;
          }
          since = page.next;
        }
        this.emit('aps');
      }
      if (Date.now() - this.lastTrackPoll >= 2000) {
        this.lastTrackPoll = Date.now();
        let changed = false;
        for (let guard = 0; guard < 10; guard++) {
          const page = await api.liveTrack(this.trackSeq);
          if (page.seq < this.trackSeq) {
            this.track = [];
            this.trackSeq = 0;
            changed = true;
            continue;
          }
          this.track.push(...page.pts);
          this.trackSeq = page.seq;
          changed ||= page.pts.length > 0;
          if (page.pts.length < 600) break;
        }
        if (this.track.length > 3600) this.track.splice(0, this.track.length - 3600);
        if (changed) this.emit('track');
      }
    } catch {
      /* next status retries */
    } finally {
      this.syncing = false;
    }
  }
}

export const store = new Store();
