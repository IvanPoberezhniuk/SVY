// Online map: MapLibre GL with OpenFreeMap vector tiles. The style (labels
// in the chosen language, satellite hybrid, 3D buildings + terrain, the SVY
// overlay) is built by style.ts and applied with setStyle({diff}), so a
// settings change updates the map in place and the markers stay.
//
// Failure: the base style fetch failing leaves the blank background with the
// overlay; satellite/terrain tiles failing leave blank imagery or a flat map.
// No WebGL makes the constructor throw; SvyMap then uses the canvas.

import type * as MapLibre from 'maplibre-gl';

import { apPos } from '@/core/survey/aggregate';
import { theme } from '@/theme';

import type { MapPrefs } from '../mapPrefs';
import { boundsPoints, type MapBackend, type MapData } from '../types';
import { buildStyle, OVERLAY_SOURCES, overlayData, STYLE_URL, type StyleJson } from './style';

type StyleSpec = Exclude<Parameters<MapLibre.Map['setStyle']>[0], string | null>;
type GeoJsonData = Parameters<MapLibre.GeoJSONSource['setData']>[0];

const baseStyles = new Map<string, Promise<StyleJson>>();
function fetchBase(url: string): Promise<StyleJson> {
  let p = baseStyles.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`style ${r.status}`);
      return r.json() as Promise<StyleJson>;
    });
    // A failed fetch is not cached: the next prefs change retries.
    p.catch(() => baseStyles.delete(url));
    baseStyles.set(url, p);
  }
  return p;
}

const BLANK: StyleJson = {
  version: 8, sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': theme.colors.bgBase } }],
};

export class MapLibreBackend implements MapBackend {
  private map: MapLibre.Map;
  private nav: MapLibre.NavigationControl | null = null;
  private data: MapData = { aps: [], track: [] };
  private selected: string | null = null;
  private prefs: MapPrefs | null = null;
  private fitted = false;
  /** Latest style request; an older fetch finishing late is ignored. */
  private styleSeq = 0;

  constructor(private ml: typeof MapLibre, el: HTMLElement, private onPick: (bssid: string) => void) {
    this.map = new ml.Map({
      container: el,
      style: BLANK as unknown as StyleSpec,
      center: [0, 0],
      zoom: 1,
      maxPitch: 70,
      attributionControl: false,
      // Labels in CJK are drawn from a local font, not downloaded glyphs.
      localIdeographFontFamily: 'sans-serif',
    });
    this.map.on('click', 'svy-aps', (e) => {
      const b: unknown = e.features?.[0]?.properties.bssid;
      if (typeof b === 'string') this.onPick(b);
    });
    this.map.on('mouseenter', 'svy-aps', () => { this.map.getCanvas().style.cursor = 'pointer'; });
    this.map.on('mouseleave', 'svy-aps', () => { this.map.getCanvas().style.cursor = ''; });
    // Tile errors (offline imagery, terrain) are expected in the field; the
    // map keeps drawing what it has.
    this.map.on('error', (e) => console.warn('map:', e.error.message));
  }

  setPrefs(p: MapPrefs): void {
    const prev = this.prefs;
    this.prefs = p;
    void this.applyStyle();
    if (prev?.view !== p.view) this.applyView(p.view === '3d', prev !== null);
  }

  private async applyStyle(): Promise<void> {
    const p = this.prefs;
    if (!p) return;
    const seq = ++this.styleSeq;
    let base: StyleJson;
    try {
      base = await fetchBase(STYLE_URL[p.theme]);
    } catch (e) {
      console.warn('map style:', e);
      return;
    }
    if (seq !== this.styleSeq) return;
    const style = buildStyle(base, p, overlayData(this.data, this.selected), navigator.languages);
    this.map.setStyle(style as unknown as StyleSpec, { diff: true });
  }

  /** 3D: tilt, rotate, compass; 2D: flat, north up, no rotation. */
  private applyView(is3d: boolean, animate: boolean): void {
    const m = this.map;
    if (this.nav) m.removeControl(this.nav);
    this.nav = new this.ml.NavigationControl({ showCompass: is3d, visualizePitch: is3d });
    // Zoom top right: bottom right holds the Live FABs, bottom left the AP panel.
    m.addControl(this.nav, 'top-right');
    if (is3d) {
      m.dragRotate.enable();
      m.touchZoomRotate.enableRotation();
      m.touchPitch.enable();
    } else {
      m.dragRotate.disable();
      m.touchZoomRotate.disableRotation();
      m.touchPitch.disable();
    }
    const cam = { pitch: is3d ? theme.map.pitch3d : 0, ...(is3d ? {} : { bearing: 0 }) };
    if (animate) m.easeTo(cam);
    else m.jumpTo(cam);
  }

  set(d: MapData): void {
    this.data = d;
    this.pushOverlay();
    if (!this.fitted) this.fit();
  }

  private pushOverlay(): void {
    const o = overlayData(this.data, this.selected);
    const S = OVERLAY_SOURCES;
    for (const k of Object.keys(S) as (keyof typeof S)[]) {
      const src = this.map.getSource<MapLibre.GeoJSONSource>(S[k]);
      // Not there yet: the style being loaded already carries this data.
      src?.setData(o[k] as unknown as GeoJsonData);
    }
  }

  fit(): void {
    const pts = boundsPoints(this.data, apPos);
    if (pts.length === 0) return;
    this.fitted = true;
    let [s, w, n, e] = [90, 180, -90, -180];
    for (const [lat, lon] of pts) {
      s = Math.min(s, lat); n = Math.max(n, lat);
      w = Math.min(w, lon); e = Math.max(e, lon);
    }
    this.map.fitBounds([[w, s], [e, n]], { padding: 30, maxZoom: 18, duration: 0 });
  }

  select(bssid: string | null): void {
    this.selected = bssid;
    this.pushOverlay();
    if (!bssid) return;
    const ap = this.data.aps.find((a) => a.bssid === bssid);
    const pos = ap ? apPos(ap) : null;
    if (pos) this.map.panTo([pos[1], pos[0]]);
  }

  resize(): void {
    this.map.resize();
  }

  destroy(): void {
    this.styleSeq++;
    this.map.remove();
  }
}
