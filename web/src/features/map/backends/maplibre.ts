// Online map: MapLibre GL with OpenFreeMap vector tiles. The style (labels
// in the chosen language, satellite hybrid, 3D buildings + terrain, the SVY
// overlay) is built by style.ts and applied with setStyle({diff}), so a
// settings change updates the map in place and the markers stay. APs that
// overlap on screen are drawn as one numbered group (GeoJSON clustering).
//
// Failure: the base style fetch failing leaves the blank background with the
// overlay; satellite/terrain tiles failing leave blank imagery or a flat map.
// No WebGL makes the constructor throw; SvyMap then uses the canvas.

import type * as MapLibre from 'maplibre-gl';

import { apPos, type LatLon } from '@/core/survey/aggregate';
import { currentTheme, theme } from '@/theme';

import type { MapPrefs } from '../map-prefs';
import { boundsPoints, CARD_LIFT_PX, cardShift, FOCUS_ZOOM, MAX_ZOOM, type MapBackend, type MapData, type MapEvents } from '../map.types';
import { AP_LAYERS, buildStyle, COUNT_ICON_PREFIX, GROUP_LAYER, OVERLAY_SOURCES, overlayData, STYLE_URL, type StyleJson } from './style';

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

/** Steepest 3D tilt, degrees. */
const MAX_PITCH = 70;
/** Zoom levels above the min zoom over which the allowed tilt grows from 0 to MAX_PITCH. */
const PITCH_RAMP = 3;

const blank = (): StyleJson => ({
  version: 8, sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': currentTheme().colors.bgBase } }],
});

/** A group count as an image: bold mono, the marker edge colour, as the
 *  canvas backend draws it. Sized to the digits' ink, so the symbol's centre
 *  is the digits' centre. Null without a 2D context. */
function countImage(text: string): { data: ImageData; ratio: number } | null {
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  const g = document.createElement('canvas').getContext('2d');
  if (!g) return null;
  const font = `bold ${theme.fontSize.sm} ${theme.font.mono}`;
  g.font = font;
  const m = g.measureText(text);
  const w = Math.ceil(m.width) + 2;
  const h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 2;
  g.canvas.width = Math.ceil(w * ratio);
  g.canvas.height = Math.ceil(h * ratio);
  // Resizing the canvas resets the context state.
  g.scale(ratio, ratio);
  g.font = font;
  g.fillStyle = currentTheme().colors.markerEdge;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(text, w / 2, 1 + m.actualBoundingBoxAscent);
  return { data: g.getImageData(0, 0, g.canvas.width, g.canvas.height), ratio };
}

export class MapLibreBackend implements MapBackend {
  private map: MapLibre.Map;
  private nav: MapLibre.NavigationControl | null = null;
  private data: MapData = { aps: [], track: [] };
  private selected: string | null = null;
  private prefs: MapPrefs | null = null;
  private fitted = false;
  /** Tilt the user wants (3D default or their last tilt); limitPitch may hold it lower. */
  private wantPitch = 0;
  /** Info card element, the Marker that pins it, and the AP it is pinned to. */
  private cardEl: HTMLElement | null = null;
  private card: MapLibre.Marker | null = null;
  private cardAt: string | null = null;
  /** Latest style request; an older fetch finishing late is ignored. */
  private styleSeq = 0;

  constructor(private ml: typeof MapLibre, el: HTMLElement, private events: MapEvents) {
    this.map = new ml.Map({
      container: el,
      style: blank() as unknown as StyleSpec,
      center: [0, 0],
      zoom: 1,
      maxZoom: MAX_ZOOM,
      maxPitch: MAX_PITCH,
      attributionControl: false,
      // Labels in CJK are drawn from a local font, not downloaded glyphs.
      localIdeographFontFamily: 'sans-serif',
    });
    // Topmost AP under the pointer. At the deepest zoom APs are not grouped,
    // so those at one spot overlap: a click on several lists them.
    this.map.on('click', [...AP_LAYERS], (e) => {
      const ids = [...new Set((e.features ?? []).map((f) => f.properties.bssid as unknown))]
        .filter((b): b is string => typeof b === 'string');
      if (ids.length > 1 && this.map.getZoom() >= MAX_ZOOM - 0.01) this.events.onGroup(ids);
      else if (ids.length > 0) this.events.onPick(ids[0]!);
    });
    this.map.on('click', GROUP_LAYER, (e) => void this.openGroup(e.features?.[0]));
    for (const id of [...AP_LAYERS, GROUP_LAYER]) {
      this.map.on('mouseenter', id, () => { this.map.getCanvas().style.cursor = 'pointer'; });
      this.map.on('mouseleave', id, () => { this.map.getCanvas().style.cursor = ''; });
    }
    // Tile errors (offline imagery, terrain) are expected in the field; the
    // map keeps drawing what it has.
    this.map.on('error', (e) => console.warn('map:', e.error.message));
    // Group counts: drawn here in the app's mono font the first time a count
    // shows (and again after a style reload drops the images).
    this.map.on('styleimagemissing', (e: { id: string }) => {
      if (!e.id.startsWith(COUNT_ICON_PREFIX) || this.map.hasImage(e.id)) return;
      const img = countImage(e.id.slice(COUNT_ICON_PREFIX.length));
      if (img) this.map.addImage(e.id, img.data, { pixelRatio: img.ratio });
    });
    this.map.on('zoom', this.limitPitch);
    this.map.on('pitchend', (e) => { if (e.originalEvent) this.wantPitch = this.map.getPitch(); });
    this.fitMinZoom();
  }

  /** Never zoom out past the point where the world is shorter than the map
   *  box: below that, empty bands show above and below it. The world is
   *  512 px tall at zoom 0 and doubles per zoom level; sideways the world
   *  repeats, so only the height counts. */
  private fitMinZoom(): void {
    const h = this.map.getContainer().clientHeight;
    if (h > 0) this.map.setMinZoom(Math.max(0, Math.log2(h / 512)));
    this.limitPitch();
  }

  /** A tilted camera looks past the top of the viewport, so near the min
   *  zoom it would see beyond the north edge of the world (black). Tilt is
   *  allowed in steps: none at the min zoom, the full 3D tilt from
   *  PITCH_RAMP levels above it. Zooming back in restores the wanted tilt. */
  private limitPitch = (): void => {
    const m = this.map;
    const cap = Math.min(MAX_PITCH, Math.max(0, ((m.getZoom() - m.getMinZoom()) / PITCH_RAMP) * MAX_PITCH));
    if (Math.abs(m.getMaxPitch() - cap) < 0.5) return;
    m.setMaxPitch(cap);
    const want = Math.min(this.wantPitch, cap);
    if (this.prefs?.view === '3d' && m.getPitch() < want - 0.5) m.setPitch(want);
  };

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
      if (seq === this.styleSeq) this.events.onStyleError();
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
    this.wantPitch = is3d ? theme.map.pitch3d : 0;
    const cam = { pitch: Math.min(this.wantPitch, m.getMaxPitch()), ...(is3d ? {} : { bearing: 0 }) };
    if (animate) m.easeTo(cam);
    else m.jumpTo(cam);
  }

  set(d: MapData): void {
    this.data = d;
    this.pushOverlay();
    // The position estimate moves as sightings come in.
    this.placeCard();
    if (!this.fitted) this.fit();
  }

  /** Zoom in just far enough for the group to split (at the deepest zoom at
   *  the latest, where nothing is grouped). */
  private async openGroup(f: MapLibre.MapGeoJSONFeature | undefined): Promise<void> {
    const src = this.map.getSource<MapLibre.GeoJSONSource>(OVERLAY_SOURCES.aps);
    const id: unknown = f?.properties.cluster_id;
    const count: unknown = f?.properties.point_count;
    if (!src || !f || typeof id !== 'number' || typeof count !== 'number' || f.geometry.type !== 'Point') return;
    const center = f.geometry.coordinates as [number, number];
    try {
      const zoom = await src.getClusterExpansionZoom(id);
      if (zoom <= this.map.getMaxZoom()) {
        this.map.easeTo({ center, zoom });
        return;
      }
      const leaves = await src.getClusterLeaves(id, count, 0);
      const ids = leaves.map((l) => l.properties?.bssid as unknown).filter((b): b is string => typeof b === 'string');
      if (ids.length > 0) this.events.onGroup(ids);
    } catch (e) {
      // The source data changed under the click (new scan): the id is gone.
      console.warn('map group:', e);
    }
  }

  setCard(el: HTMLElement | null, anchor: string | null): void {
    const moved = anchor !== this.cardAt || el !== this.cardEl;
    this.cardAt = anchor;
    if (el !== this.cardEl) {
      this.card?.remove();
      this.card = el ? new this.ml.Marker({ element: el, anchor: 'bottom', offset: [0, -CARD_LIFT_PX] }) : null;
      this.cardEl = el;
    }
    this.placeCard();
    if (!moved || !el) return;
    // A pick pans to the AP first; reveal once that settles.
    if (this.map.isMoving()) this.map.once('moveend', this.revealCard);
    else requestAnimationFrame(this.revealCard);
  }

  /** Pan just enough for a newly opened card to fit on the map. */
  private revealCard = (): void => {
    const el = this.cardEl;
    if (!el?.isConnected) return;
    const [dx, dy] = cardShift(el.getBoundingClientRect(), this.map.getContainer().getBoundingClientRect());
    // panBy moves the camera: the content moves the other way.
    if (dx !== 0 || dy !== 0) this.map.panBy([-dx, -dy]);
  };

  /** On the map at the anchor AP, or off it when there is no card or position. */
  private placeCard(): void {
    const m = this.card;
    if (!m) return;
    const ap = this.cardAt ? this.data.aps.find((a) => a.bssid === this.cardAt) : undefined;
    const pos = ap ? apPos(ap) : null;
    if (!pos) {
      m.remove();
      return;
    }
    m.setLngLat([pos[1], pos[0]]);
    if (!m.getElement().isConnected) m.addTo(this.map);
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
    this.placeCard();
    if (!bssid) return;
    const ap = this.data.aps.find((a) => a.bssid === bssid);
    const pos = ap ? apPos(ap) : null;
    if (pos) this.map.panTo([pos[1], pos[0]]);
  }

  /** Replaces the pan still running from select(); the card is revealed on moveend. */
  zoomTo(bssid: string): void {
    const ap = this.data.aps.find((a) => a.bssid === bssid);
    const pos = ap ? apPos(ap) : null;
    if (pos) this.map.easeTo({ center: [pos[1], pos[0]], zoom: Math.max(this.map.getZoom(), FOCUS_ZOOM) });
  }

  centerOn(pos: LatLon): void {
    // Linear and short: called about 15 times a second while playing.
    this.map.easeTo({ center: [pos[1], pos[0]], duration: 120, easing: (k) => k });
  }

  resize(): void {
    // resize() clears the canvas and repaints on the next frame, so a drag
    // (panel separator, window edge) flashes a blank map; redraw() paints now.
    this.map.resize();
    this.fitMinZoom();
    this.map.redraw();
  }

  destroy(): void {
    this.styleSeq++;
    this.card?.remove();
    this.map.remove();
  }
}
