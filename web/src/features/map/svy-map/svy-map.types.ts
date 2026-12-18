import { type Ref } from 'react';

import type { MapData } from '../map.types';

export interface MapHandle {
  fit(): void;
  /** Centre on the AP and zoom in (table row double-click). */
  zoomTo(bssid: string): void;
}

export interface Props {
  data: MapData;
  selected: string | null;
  onPick: (bssid: string) => void;
  /** `fill`: covers its positioned parent (live view); `panel`: bordered block (session viewer). */
  variant?: 'fill' | 'panel';
  /** Map only: zoom, badge and the AP card are hidden (the live map under
   *  another page). */
  idle?: boolean;
  /** Keep `data.here` in the middle (session playback). */
  follow?: boolean;
  ref?: Ref<MapHandle>;
}

export type Kind = 'probing' | 'online' | 'canvas';
