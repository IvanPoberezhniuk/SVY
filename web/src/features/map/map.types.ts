import type { ApRow, LatLon } from '@/core/survey/aggregate';

import type { MapPrefs } from './map-prefs';

export interface MapData {
  aps: ApRow[];
  track: LatLon[];
  /** Merged survey: each session's route, drawn like `track`, never joined. */
  tracks?: LatLon[][];
  /** Session playback: the route not flown yet, drawn dim under `track`. */
  trackAhead?: LatLon[];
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
  /** Centre on the AP and zoom in to at least FOCUS_ZOOM (never out);
   *  nothing if it has no position. */
  zoomTo(bssid: string): void;
  /** Element to pin above the AP `anchor` (info card or group list), or
   *  null for none. */
  setCard(el: HTMLElement | null, anchor: string | null): void;
  resize(): void;
  /** Keep `pos` in the middle of the map (playback follow), without zooming. */
  centerOn?(pos: LatLon): void;
  destroy(): void;
}

/** Info card bottom edge above the AP centre, px: the selected marker
 *  (radius 9 + ring 3) plus the card's 7 px arrow and a 2 px gap. */
export const CARD_LIFT_PX = 21;

/** Margin kept between a newly opened card and the map edge, px. The top is
 *  wider: the HUD island covers it. */
const CARD_EDGE_PX = 12;
const CARD_TOP_PX = 64;

/** How far, px, to move the map content so a card at `card` fits in `box`:
 *  positive x/y moves it right/down. Zero when it already fits. */
export function cardShift(card: DOMRect, box: DOMRect): [number, number] {
  const left = box.left + CARD_EDGE_PX - card.left;
  const right = box.right - CARD_EDGE_PX - card.right;
  const dx = left > 0 ? left : right < 0 ? right : 0;
  const dy = Math.max(0, box.top + CARD_TOP_PX - card.top);
  return [dx, dy];
}

/** Markers closer than this on screen, px, merge into one numbered group.
 *  Groups are drawn up to 13 px in radius (16 past 100 APs), so two groups
 *  closer than about 24 px would still overlap each other. */
export const GROUP_RADIUS_PX = 24;

/** Deepest map zoom. No groups here: every AP is its own dot, and clicking
 *  dots that overlap (APs at one spot) lists them (onGroup). */
export const MAX_ZOOM = 20;

/** Zoom a double-clicked table row zooms the map to: street level, as deep
 *  as fit() goes. */
export const FOCUS_ZOOM = 18;

/** Map backend callbacks into React. */
export interface MapEvents {
  /** An AP marker was clicked. */
  onPick(bssid: string): void;
  /** Overlapping APs (at one spot) were clicked at the deepest zoom. */
  onGroup(bssids: string[]): void;
  /** The map style for new settings did not load; the old map stays. */
  onStyleError(): void;
}

export function boundsPoints(d: MapData, apPos: (ap: ApRow) => LatLon | null): LatLon[] {
  const pts: LatLon[] = [d.track, ...(d.tracks ?? [])].flat();
  for (const ap of d.aps) {
    const p = apPos(ap);
    if (p) pts.push(p);
  }
  if (d.here) pts.push(d.here.pos);
  return pts;
}
