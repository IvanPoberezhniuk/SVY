// Builds the MapLibre style from an OpenFreeMap style JSON plus the map
// prefs: label language, satellite hybrid, 3D buildings, terrain source and
// the SVY overlay (track, APs, selection, marks, "you are here"). Pure: works
// on plain JSON, no maplibre import, covered by vitest.

import { apPos, type LatLon } from '@/core/survey/aggregate';
import { rssiColor, theme } from '@/theme';

import { resolveLang, type MapPrefs } from '../mapPrefs';
import type { MapData } from '../types';

const C = theme.colors;
const M = theme.map;

export const STYLE_URL: Record<MapPrefs['theme'], string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};
/** Esri World Imagery: keyless; free non-commercial use with attribution. */
export const SAT_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
/** AWS Terrain Tiles (Mapzen Terrarium encoding), keyless. */
export const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const ATTRIBUTION: Record<MapPrefs['base'], string> = {
  plain: '© OpenFreeMap © OpenStreetMap',
  satellite: '© Esri, Maxar, Earthstar Geographics © OpenStreetMap',
};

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
  track: FeatureCollection;
  aps: FeatureCollection;
  marks: FeatureCollection;
  here: FeatureCollection;
}

/** Overlay source ids, in draw order (last on top). */
export const OVERLAY_SOURCES = { track: 'svy-track', aps: 'svy-aps', marks: 'svy-marks', here: 'svy-here' } as const;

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
    const f = point(pos, { bssid: ap.bssid, color: rssiColor(ap.rssi), sel: ap.bssid === selected });
    if (ap.bssid === selected) sel = f;
    else aps.push(f);
  }
  // The selected AP last, so it is drawn above the others.
  if (sel) aps.push(sel);
  return {
    track: fc(d.track.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: d.track.map(ll) }, properties: {} }] : []),
    aps: fc(aps),
    marks: fc((d.marks ?? []).map((p) => point(p))),
    here: fc(d.here ? [point(d.here.pos, { stale: d.here.stale })] : []),
  };
}

function overlayLayers(): StyleLayer[] {
  const S = OVERLAY_SOURCES;
  return [
    { id: 'svy-track', type: 'line', source: S.track, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.accent, 'line-width': 3, 'line-opacity': 0.8 } },
    {
      id: 'svy-aps', type: 'circle', source: S.aps,
      paint: {
        'circle-color': ['get', 'color'],
        'circle-opacity': 0.9,
        'circle-radius': ['case', ['get', 'sel'], 9, 5],
        'circle-stroke-width': ['case', ['get', 'sel'], 3, 1],
        'circle-stroke-color': ['case', ['get', 'sel'], C.markerRing, C.markerEdge],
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
      [S.track]: geo(overlay.track),
      [S.aps]: geo(overlay.aps),
      [S.marks]: geo(overlay.marks),
      [S.here]: geo(overlay.here),
    },
    layers: [...layers, ...overlayLayers()],
  };
  if (prefs.view === '3d') out.terrain = terrainSpec();
  else delete out.terrain;
  return out;
}
