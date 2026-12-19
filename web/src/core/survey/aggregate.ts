// AP rows: one shape for the live table (/api/live/aps) and for decrypted
// sessions (aggregated here exactly like tools/svy.py aggregate()).

import {
  bssidStr, F_HIDDEN, lat, lon, posValid, REC_OBS, ssidStr, timeValid, type SvyRecord,
} from '../crypto/record';

export type LatLon = [number, number];

export interface ApRow {
  bssid: string;
  ssid: string;
  hidden: boolean;
  ch: number;
  auth: number;
  cipher: number;
  phy: number;
  rssi: number;      // strongest RSSI seen, dBm
  n: number;         // sightings
  first: number;     // unix s, 0 if never time-valid
  last: number;
  seq?: number;      // live table only
  sessions?: number[]; // merged survey only: ids of the sessions that saw it, ascending
  best: LatLon | null;
  est: LatLon | null;
}

export function rssiWeight(rssi: number): number {
  return 10 ** ((Math.min(Math.max(rssi, -100), 0) + 100) / 20);
}

type Acc = ApRow & { w: number; wlat: number; wlon: number; bestRssi: number };

/** aggregate() one record at a time: session playback adds the records up
 *  to the playhead as it moves forward instead of re-reading them all. */
export class Aggregator {
  private readonly aps = new Map<string, Acc>();

  add(r: SvyRecord): void {
    if (r.type !== REC_OBS) return;
    const key = bssidStr(r.bssid);
    let ap = this.aps.get(key);
    if (ap === undefined) {
      ap = {
        bssid: key, ssid: '', hidden: true, ch: r.channel, auth: r.auth, cipher: r.cipher, phy: r.phy,
        rssi: r.rssi, n: 0, first: 0, last: 0, best: null, est: null,
        w: 0, wlat: 0, wlon: 0, bestRssi: -128,
      };
      this.aps.set(key, ap);
    }
    if (r.ssid.length > 0 && (r.flags & F_HIDDEN) === 0) {
      ap.ssid = ssidStr(r.ssid);
      ap.hidden = false;
    }
    ap.ch = r.channel;
    ap.auth = r.auth;
    ap.cipher = r.cipher;
    ap.phy = r.phy;
    ap.n += 1;
    ap.rssi = Math.max(ap.rssi, r.rssi);
    if (timeValid(r)) {
      ap.first = ap.first || r.unixS;
      ap.last = r.unixS;
    }
    if (posValid(r)) {
      const w = rssiWeight(r.rssi);
      ap.w += w;
      ap.wlat += w * lat(r);
      ap.wlon += w * lon(r);
      if (ap.best === null || r.rssi > ap.bestRssi) {
        ap.best = [lat(r), lon(r)];
        ap.bestRssi = r.rssi;
      }
    }
  }

  /** A snapshot: later add() calls do not change the rows returned. */
  rows(): ApRow[] {
    return Array.from(this.aps.values(), ({ w, wlat, wlon, bestRssi: _b, ...row }) => ({
      ...row,
      est: w > 0 ? ([wlat / w, wlon / w] as LatLon) : null,
    }));
  }
}

export function aggregate(records: SvyRecord[]): ApRow[] {
  const agg = new Aggregator();
  for (const r of records) agg.add(r);
  return agg.rows();
}

/** Which of the parts saw each AP (by BSSID), in the order of the parts. */
export function seenIn<T>(parts: readonly { name: T; records: readonly SvyRecord[] }[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const { name, records } of parts) {
    const here = new Set(records.filter((r) => r.type === REC_OBS).map((r) => bssidStr(r.bssid)));
    for (const b of here) out.set(b, [...(out.get(b) ?? []), name]);
  }
  return out;
}

/** Map position of an AP: the centroid if known, else the best sighting. */
export const apPos = (ap: ApRow): LatLon | null => ap.est ?? ap.best;
