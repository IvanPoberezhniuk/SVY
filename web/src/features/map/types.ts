import type { ApRow, LatLon } from '@/core/survey/aggregate';

import type { MapPrefs } from './mapPrefs';

export interface MapData {
  aps: ApRow[];
  track: LatLon[];
  marks?: LatLon[];
  here?: { pos: LatLon; stale: boolean } | null;
}

/** What the React wrapper drives; MapLibre and the canvas fallback implement it. */
export interface MapBackend {
  set(d: MapData): void;
  /** View, style, base map and label language (the canvas ignores them). */
  setPrefs?(p: MapPrefs): void;
  fit(): void;
  select(bssid: string | null): void;
  resize(): void;
  destroy(): void;
}

export function boundsPoints(d: MapData, apPos: (ap: ApRow) => LatLon | null): LatLon[] {
  const pts: LatLon[] = [...d.track];
  for (const ap of d.aps) {
    const p = apPos(ap);
    if (p) pts.push(p);
  }
  if (d.here) pts.push(d.here.pos);
  return pts;
}
