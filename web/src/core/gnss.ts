// Satellites in view (GET /api/gps/sky, from the GPS module's GSV/GSA
// sentences): decoding, constellation names and signal-quality grading.

import type { GpsSkyRaw } from './api';

export type GnssSystem = 'GPS' | 'SBAS' | 'GLONASS' | 'Galileo' | 'BeiDou' | 'QZSS' | 'NavIC' | '?';

export interface Sat {
  /** Unique within one sky: system + prn + signal. */
  key: string;
  /** The satellite whatever its signal (the module drops the signal id when it
   *  loses track): stays the same from one sky to the next. Unique within one sky. */
  id: string;
  system: GnssSystem;
  /** One-letter RINEX-style prefix: G, S, R, E, C, J, I. */
  letter: string;
  prn: number;
  signal: string;
  elevation: number | null;
  azimuth: number | null;
  /** Signal strength, dB-Hz; 0 = in view (almanac) but not tracked. */
  cno: number;
  used: boolean;
}

export interface Sky {
  seen: boolean;
  ageMs: number | null;
  /** 1 = no fix, 2 = 2D, 3 = 3D, 0 = unknown. */
  fixMode: number;
  pdop: number | null;
  hdop: number | null;
  vdop: number | null;
  dropped: number;
  sats: Sat[];
}

// NMEA 4.10 system IDs (svy_gnss_t).
const SYSTEMS: Record<number, [GnssSystem, string]> = {
  1: ['GPS', 'G'], 2: ['GLONASS', 'R'], 3: ['Galileo', 'E'], 4: ['BeiDou', 'C'], 5: ['QZSS', 'J'], 6: ['NavIC', 'I'],
};

// NMEA 4.11 signal IDs per system (u-blox M10 is single band L1).
const SIGNALS: Partial<Record<GnssSystem, Record<number, string>>> = {
  GPS: { 1: 'L1 C/A', 6: 'L2 CL', 5: 'L2 CM', 7: 'L5 I', 8: 'L5 Q' },
  SBAS: { 1: 'L1 C/A' },
  GLONASS: { 1: 'L1 OF', 3: 'L2 OF' },
  Galileo: { 7: 'E1', 1: 'E5a', 2: 'E5b' },
  BeiDou: { 1: 'B1I', 3: 'B1C', 5: 'B2a', 11: 'B2I' },
  QZSS: { 1: 'L1 C/A', 4: 'L1S', 5: 'L2 CM' },
};

/** Display order of the constellations. */
export const SYSTEM_ORDER: GnssSystem[] = ['GPS', 'Galileo', 'BeiDou', 'GLONASS', 'QZSS', 'SBAS', 'NavIC', '?'];

export function decodeSky(r: GpsSkyRaw): Sky {
  const all = r.sats.map(([sys, prn, sig, el, az, cno, used]): Sat => {
    let [system, letter] = SYSTEMS[sys] ?? (['?', '?'] as [GnssSystem, string]);
    // u-blox NMEA 4.11 reports SBAS under the GP talker with PRN 33..64.
    if (system === 'GPS' && prn >= 33 && prn <= 64) [system, letter] = ['SBAS', 'S'];
    return {
      key: `${sys}-${prn}-${sig}`,
      id: `${sys}-${prn}`,
      system,
      letter,
      prn,
      signal: sig === 0 ? '' : SIGNALS[system]?.[sig] ?? `sig ${sig}`,
      elevation: el,
      azimuth: az,
      cno,
      used: used === 1,
    };
  });
  // One row per key (React keys must be unique). The firmware should never
  // repeat a satellite, but a lost GSV line once did; keep the last copy.
  const unique = [...new Map(all.map((s) => [s.key, s])).values()];
  unique.sort((a, b) => SYSTEM_ORDER.indexOf(a.system) - SYSTEM_ORDER.indexOf(b.system) || a.prn - b.prn || a.key.localeCompare(b.key));
  // The same satellite on two signals: the second one gets its own id.
  const copies = new Map<string, number>();
  for (const s of unique) {
    const n = (copies.get(s.id) ?? 0) + 1;
    copies.set(s.id, n);
    if (n > 1) s.id += `#${n}`;
  }
  return { seen: r.seen, ageMs: r.age_ms, fixMode: r.fix_mode, pdop: r.pdop, hdop: r.hdop, vdop: r.vdop, dropped: r.dropped, sats: unique };
}

export type CnoGrade = 'strong' | 'ok' | 'weak' | 'none';

/** C/N0 grade: >= 35 dB-Hz strong, >= 25 usable, below weak, 0 not tracked. */
export function cnoGrade(cno: number): CnoGrade {
  if (cno <= 0) return 'none';
  if (cno >= 35) return 'strong';
  if (cno >= 25) return 'ok';
  return 'weak';
}

export interface SystemCount {
  system: GnssSystem;
  inView: number;
  tracked: number;
  used: number;
}

/** In view / tracked (C/N0 > 0) / used, per constellation, in display order. */
export function countBySystem(sats: Sat[]): SystemCount[] {
  const m = new Map<GnssSystem, SystemCount>();
  for (const s of sats) {
    let c = m.get(s.system);
    if (c === undefined) m.set(s.system, (c = { system: s.system, inView: 0, tracked: 0, used: 0 }));
    c.inView++;
    if (s.cno > 0) c.tracked++;
    if (s.used) c.used++;
  }
  return SYSTEM_ORDER.flatMap((sys) => m.get(sys) ?? []);
}
