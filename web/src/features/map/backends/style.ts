// Builds the MapLibre style from an OpenFreeMap style JSON plus the map
// prefs: label language, satellite hybrid, 3D buildings, terrain source and
// the SVY overlay (track, APs grouped where they overlap, selection, marks,
// "you are here"). Pure: works
// on plain JSON, no maplibre import, covered by vitest.

import { apPos, type LatLon } from '@/core/survey/aggregate';
import { currentTheme, rssiBands, rssiColor, theme } from '@/theme';

import { resolveLang, type MapPrefs } from '../map-prefs';
import { GROUP_RADIUS_PX, MAX_ZOOM, type MapData } from '../map.types';

/** Map tokens that do not change with the colour theme. */
const M = theme.map;

export const STYLE_URL: Record<MapPrefs['theme'], string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};
/** Esri World Imagery: keyless; free non-commercial use with attribution. */
export const SAT_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
/** AWS Terrain Tiles (Mapzen Terrarium encoding), keyless. */
export const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const DEM_SOURCE = 'svy-dem';
export const BUILDINGS_3D = 'svy-buildings-3d';
const SAT_SOURCE = 'svy-sat';
const VECTOR_SOURCE = 'openmaptiles';

/** The parts of a style layer this module reads or writes. */
export interface StyleLayer {
  id: string;
  type: string;
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  filter?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
}

export interface StyleJson {
  version: number;
  sources: Record<string, unknown>;
  layers: StyleLayer[];
  [k: string]: unknown;
}

// ---- overlay -----------------------------------------------------------------

type Feature = { type: 'Feature'; geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> };
export interface FeatureCollection { type: 'FeatureCollection'; features: Feature[] }

export interface Overlay {
  trackAhead: FeatureCollection;
  track: FeatureCollection;
  /** Every AP with a position except the selected one; grouped by MapLibre. */
  aps: FeatureCollection;
  /** The selected AP alone: never grouped, drawn above the groups. */
  apSel: FeatureCollection;
  marks: FeatureCollection;
  here: FeatureCollection;
}

/** Overlay source ids, in draw order (last on top). */
export const OVERLAY_SOURCES = { trackAhead: 'svy-track-ahead', track: 'svy-track', aps: 'svy-aps', apSel: 'svy-ap-sel', marks: 'svy-marks', here: 'svy-here' } as const;
/** Layers that draw groups of APs and a single AP (click targets). */
export const GROUP_LAYER = 'svy-ap-groups';
export const AP_LAYERS = ['svy-aps', 'svy-ap-sel'] as const;

const fc = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
/** [lat, lon] -> GeoJSON [lon, lat]. */
const ll = (p: LatLon): [number, number] => [p[1], p[0]];
const point = (p: LatLon, properties: Record<string, unknown> = {}): Feature => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: ll(p) }, properties,
});

export function overlayData(d: MapData, selected: string | null): Overlay {
  const aps: Feature[] = [];
  let sel: Feature | null = null;
  for (const ap of d.aps) {
    const pos = apPos(ap);
    if (pos === null) continue;
    const f = point(pos, { bssid: ap.bssid, rssi: ap.rssi, color: rssiColor(ap.rssi) });
    if (ap.bssid === selected) sel = f;
    else aps.push(f);
  }
  const line = (pts: LatLon[] | undefined): FeatureCollection =>
    fc(pts && pts.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts.map(ll) }, properties: {} }] : []);
  return {
    trackAhead: line(d.trackAhead),
    track: fc(d.track.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: d.track.map(ll) }, properties: {} }] : []),
    aps: fc(aps),
    apSel: fc(sel ? [sel] : []),
    marks: fc((d.marks ?? []).map((p) => point(p))),
    here: fc(d.here ? [point(d.here.pos, { stale: d.here.stale })] : []),
  };
}

/** Group colour: the band of its strongest AP (`best`), as rssiColor. */
function bestColorExpr(): unknown[] {
  const bands = [...rssiBands()].reverse();
  return ['step', ['get', 'best'], currentTheme().colors.err, ...bands.flatMap((b) => [b.min, b.color])];
}

/** Font for the group counts: the base style's own, so its glyphs exist. */
function countFont(base: StyleJson): unknown {
  return base.layers.find((l) => l.type === 'symbol' && l.layout?.['text-font'] !== undefined)?.layout?.['text-font'] ?? ['Noto Sans Regular'];
}

function overlayLayers(font: unknown): StyleLayer[] {
  const S = OVERLAY_SOURCES;
  const C = currentTheme().colors;
  const isGroup = ['has', 'point_count'];
  return [
    { id: 'svy-track-ahead', type: 'line', source: S.trackAhead, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.text, 'line-width': 2, 'line-opacity': 0.3 } },
    { id: 'svy-track', type: 'line', source: S.track, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.accent, 'line-width': 3, 'line-opacity': 0.8 } },
    {
      id: 'svy-aps', type: 'circle', source: S.aps, filter: ['!', isGroup],
      paint: {
        'circle-color': ['get', 'color'],
        'circle-opacity': 0.9,
        'circle-radius': 5,
        'circle-stroke-width': 1,
        'circle-stroke-color': C.markerEdge,
      },
    },
    {
      id: GROUP_LAYER, type: 'circle', source: S.aps, filter: isGroup,
      paint: {
        'circle-color': bestColorExpr(),
        'circle-opacity': 0.9,
        'circle-radius': ['step', ['get', 'point_count'], 10, 10, 13, 100, 16],
        'circle-stroke-width': 1.5,
        'circle-stroke-color': C.markerEdge,
      },
    },
    {
      id: 'svy-ap-count', type: 'symbol', source: S.aps, filter: isGroup,
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': font,
        'text-size': 12,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': C.markerEdge },
    },
    {
      id: 'svy-ap-sel', type: 'circle', source: S.apSel,
      paint: {
        'circle-color': ['get', 'color'],
        'circle-opacity': 0.9,
        'circle-radius': 9,
        'circle-stroke-width': 3,
        'circle-stroke-color': C.markerRing,
      },
    },
    { id: 'svy-marks', type: 'circle', source: S.marks, paint: { 'circle-radius': 6, 'circle-opacity': 0, 'circle-stroke-width': 2, 'circle-stroke-color': C.text } },
    {
      id: 'svy-here', type: 'circle', source: S.here,
      paint: {
        'circle-radius': 8, 'circle-stroke-width': 2, 'circle-stroke-color': C.markerRing,
        'circle-color': ['case', ['get', 'stale'], C.markerStale, C.accent],
      },
    },
  ];
}

// ---- base style ----------------------------------------------------------------

export const terrainSpec = (): { source: string; exaggeration: number } => ({ source: DEM_SOURCE, exaggeration: M.terrainExaggeration });

/** `name:<lang>`, then English, then Latin transliteration, then the local name. */
export function labelExpr(lang: string | null): unknown[] {
  if (lang === null) return ['get', 'name'];
  const fields = [`name:${lang}`, 'name:en', 'name:latin', 'name'].filter((f, i, a) => a.indexOf(f) === i);
  return ['coalesce', ...fields.map((f) => ['get', f])];
}

/**
 * Paint overrides for OpenFreeMap's dark style, by layer id (the same set as
 * connectionApp's applyDarkContrast): its stock greys are too close to black
 * to tell water, parks and roads from the land. A missing id is ignored.
 */
const DARK_PAINT: Record<string, Record<string, string>> = {
  water: { 'fill-color': M.darkWater },
  waterway: { 'line-color': M.darkWaterway },
  landcover_wood: { 'fill-color': M.darkPark },
  landuse_park: { 'fill-color': M.darkPark },
  building: { 'fill-color': M.darkBuilding, 'fill-outline-color': M.darkBuildingEdge },
  highway_path: { 'line-color': M.darkPath },
  highway_minor: { 'line-color': M.darkRoadMinor },
  highway_major_casing: { 'line-color': M.darkRoadMajorCasing },
  highway_major_inner: { 'line-color': M.darkRoadMajor },
  highway_major_subtle: { 'line-color': M.darkRoadMajorSubtle },
  highway_motorway_casing: { 'line-color': M.darkMotorwayCasing },
  highway_motorway_inner: { 'line-color': M.darkMotorway },
  highway_motorway_subtle: { 'line-color': M.darkMotorwaySubtle },
  railway: { 'line-color': M.darkRail },
  railway_minor: { 'line-color': M.darkRailMinor },
  railway_transit: { 'line-color': M.darkRailMinor },
};

const usesName = (tf: unknown): boolean => JSON.stringify(tf).includes('"name');

const isStreetName = (l: StyleLayer): boolean =>
  l.type === 'symbol' && l['source-layer'] === 'transportation_name' && l.layout?.['text-field'] !== undefined && usesName(l.layout['text-field']);

/**
 * The style to load: `base` is the fetched OpenFreeMap style (not changed),
 * `overlay` the current SVY data, so markers survive a style switch.
 */
export function buildStyle(base: StyleJson, prefs: MapPrefs, overlay: Overlay, navLangs: readonly string[]): StyleJson {
  const lang = resolveLang(prefs.lang, navLangs);
  const sat = prefs.base === 'satellite';
  // The stock styles draw labels in low-contrast greys; ours are near-white
  // or near-black with a solid halo, so they read on any background.
  const label = sat ? { text: M.labelSatText, halo: M.labelSatHalo }
    : prefs.theme === 'dark' ? { text: M.labelDarkText, halo: M.labelDarkHalo }
    : { text: M.labelLightText, halo: M.labelLightHalo };
  const layers: StyleLayer[] = [];
  for (const src of base.layers) {
    // The style's own 3D buildings are replaced by ours (shown only in 3D).
    if (src.type === 'fill-extrusion') continue;
    const l: StyleLayer = { ...src, layout: { ...src.layout } };
    // Flat footprints at every zoom: liberty stops them at z14, where its
    // (dropped) extrusion takes over, which left 2D without buildings.
    if (l.type === 'fill' && l['source-layer'] === 'building') delete l.maxzoom;
    const dark = prefs.theme === 'dark' ? DARK_PAINT[l.id] : undefined;
    if (dark) l.paint = { ...l.paint, ...dark };
    const tf = l.layout?.['text-field'];
    if (l.type === 'symbol' && tf !== undefined && usesName(tf)) l.layout = { ...l.layout, 'text-field': labelExpr(lang) };
    if (l.type === 'symbol' && tf !== undefined) {
      l.paint = {
        ...l.paint,
        'text-color': label.text,
        'text-halo-color': label.halo,
        'text-halo-width': M.labelHaloWidth,
        'text-halo-blur': 0,
      };
    }
    // Street names live in OpenMapTiles' transportation_name layer; place
    // names (cities, villages) are in `place` and stay. Road-number shields
    // read `ref`, not a name, so they stay too.
    if (prefs.streets === 'hide' && isStreetName(l)) l.layout = { ...l.layout, visibility: 'none' };
    // Satellite hybrid: imagery replaces area fills and the shaded relief;
    // roads, boundaries and labels stay on top.
    if (sat && (l.type === 'fill' || l.type === 'raster')) l.layout = { ...l.layout, visibility: 'none' };
    layers.push(l);
  }

  const firstSymbol = layers.findIndex((l) => l.type === 'symbol');
  const below = firstSymbol < 0 ? layers.length : firstSymbol;
  const inserts: StyleLayer[] = [
    {
      id: BUILDINGS_3D, type: 'fill-extrusion', source: VECTOR_SOURCE, 'source-layer': 'building', minzoom: 14,
      filter: ['!', ['has', 'hide_3d']],
      layout: { visibility: prefs.view === '3d' ? 'visible' : 'none' },
      paint: {
        'fill-extrusion-color': prefs.theme === 'dark' ? M.buildingDark : M.buildingLight,
        'fill-extrusion-height': ['get', 'render_height'],
        'fill-extrusion-base': ['get', 'render_min_height'],
        'fill-extrusion-opacity': 0.8,
      },
    },
  ];
  layers.splice(below, 0, ...inserts);
  if (sat) {
    const bg = layers.findIndex((l) => l.type === 'background');
    layers.splice(bg + 1, 0, { id: 'svy-sat', type: 'raster', source: SAT_SOURCE });
  }

  const S = OVERLAY_SOURCES;
  const geo = (data: FeatureCollection): unknown => ({ type: 'geojson', data });
  const out: StyleJson = {
    ...base,
    sources: {
      ...base.sources,
      [SAT_SOURCE]: { type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 19 },
      [DEM_SOURCE]: { type: 'raster-dem', tiles: [DEM_TILES], tileSize: 256, maxzoom: 15, encoding: 'terrarium' },
      [S.trackAhead]: geo(overlay.trackAhead),
      [S.track]: geo(overlay.track),
      // Markers that overlap on screen merge into a numbered group, up to
      // one level above the deepest zoom; there every AP is its own dot
      // (APs at one spot overlap; clicking them lists them).
      [S.aps]: {
        ...(geo(overlay.aps) as object),
        cluster: true,
        clusterRadius: GROUP_RADIUS_PX,
        clusterMaxZoom: MAX_ZOOM - 1,
        // Tiles cut down to the deepest zoom, so it shows its own ungrouped
        // dots, not the groups of an overzoomed coarser tile.
        maxzoom: MAX_ZOOM + 1,
        clusterProperties: { best: ['max', ['get', 'rssi']] },
      },
      [S.apSel]: geo(overlay.apSel),
      [S.marks]: geo(overlay.marks),
      [S.here]: geo(overlay.here),
    },
    layers: [...layers, ...overlayLayers(countFont(base))],
  };
  if (prefs.view === '3d') out.terrain = terrainSpec();
  else delete out.terrain;
  return out;
}
