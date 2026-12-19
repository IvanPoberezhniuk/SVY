import { describe, expect, it } from 'vitest';

import { DEFAULT_PREFS, parsePrefs, resolveLang, type MapPrefs } from '@/features/map/map-prefs';
import { BUILDINGS_3D, buildStyle, DEM_SOURCE, labelExpr, OVERLAY_SOURCES, overlayData, type StyleJson } from '@/features/map/backends/style';
import { GROUP_RADIUS_PX } from '@/features/map/map.types';
import type { ApRow } from '@/core/survey/aggregate';
import { rssiBands, rssiColor, theme } from '@/theme';

describe('map prefs', () => {
  it('falls back to defaults on bad input', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('[1]')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"view":"4d","theme":"light","lang":"xx"}')).toEqual({ ...DEFAULT_PREFS, theme: 'light' });
  });

  it('keeps valid fields', () => {
    const p: MapPrefs = { view: '3d', theme: 'light', base: 'satellite', streets: 'hide', lang: 'uk' };
    expect(parsePrefs(JSON.stringify(p))).toEqual(p);
  });

  it('resolves the label language', () => {
    expect(resolveLang('local', ['zh-CN'])).toBeNull();
    expect(resolveLang('de', ['zh-CN'])).toBe('de');
    expect(resolveLang('auto', ['uk-UA', 'en'])).toBe('uk');
    expect(resolveLang('auto', [])).toBe('en');
  });
});

const NAME_TF = ['case', ['has', 'name:nonlatin'], ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']], ['get', 'name']];
const BASE: StyleJson = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'x' } },
  layers: [
    { id: 'background', type: 'background' },
    { id: 'natural_earth', type: 'raster', source: 'ne2_shaded' },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water' },
    { id: 'road', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' },
    { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building' },
    { id: 'shield', type: 'symbol', source: 'openmaptiles', layout: { 'text-field': ['to-string', ['get', 'ref']] } },
    { id: 'city', type: 'symbol', source: 'openmaptiles', layout: { 'text-field': NAME_TF, 'text-font': ['Noto Sans Bold'] } },
  ],
};
const ap = (bssid: string, lat: number, lon: number): ApRow => ({ bssid, rssi: -50, est: [lat, lon], best: null } as unknown as ApRow);
const NO_OVERLAY = overlayData({ aps: [], track: [] }, null);
const ids = (s: StyleJson): string[] => s.layers.map((l) => l.id);
const layer = (s: StyleJson, id: string) => s.layers.find((l) => l.id === id);

describe('map style', () => {
  it('draws flat building footprints at every zoom (liberty caps them at z14)', () => {
    const base: StyleJson = {
      ...BASE,
      layers: [...BASE.layers, { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13, maxzoom: 14 }],
    };
    const b = layer(buildStyle(base, { ...DEFAULT_PREFS, theme: 'light' }, NO_OVERLAY, []), 'building');
    expect(b?.minzoom).toBe(13);
    expect(b?.maxzoom).toBeUndefined();
    expect(base.layers.at(-1)?.maxzoom).toBe(14); // base style not changed
  });

  it('relabels name layers only', () => {
    const s = buildStyle(BASE, { ...DEFAULT_PREFS, lang: 'en' }, NO_OVERLAY, []);
    expect(layer(s, 'city')?.layout?.['text-field']).toEqual(labelExpr('en'));
    expect(layer(s, 'shield')?.layout?.['text-field']).toEqual(['to-string', ['get', 'ref']]);
    expect(labelExpr('en')).toEqual(['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]);
    expect(labelExpr('uk')).toEqual(['coalesce', ['get', 'name:uk'], ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]);
    expect(buildStyle(BASE, { ...DEFAULT_PREFS, lang: 'local' }, NO_OVERLAY, []).layers.find((l) => l.id === 'city')?.layout?.['text-field']).toEqual(['get', 'name']);
  });

  it('hides street names only, keeping place names and road numbers', () => {
    const base: StyleJson = {
      ...BASE,
      layers: [
        ...BASE.layers,
        { id: 'street', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: { 'text-field': NAME_TF } },
        { id: 'street-shield', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: { 'text-field': ['get', 'ref'] } },
      ],
    };
    const vis = (streets: MapPrefs['streets'], id: string) =>
      layer(buildStyle(base, { ...DEFAULT_PREFS, streets }, NO_OVERLAY, []), id)?.layout?.visibility;
    expect(vis('hide', 'street')).toBe('none');
    expect(vis('hide', 'street-shield')).toBeUndefined();
    expect(vis('hide', 'city')).toBeUndefined();
    expect(vis('show', 'street')).toBeUndefined();
  });

  it('gives labels a high-contrast colour and halo per theme', () => {
    const colors = (p: Partial<MapPrefs>) => {
      const paint = layer(buildStyle(BASE, { ...DEFAULT_PREFS, ...p }, NO_OVERLAY, []), 'city')?.paint;
      return [paint?.['text-color'], paint?.['text-halo-color']];
    };
    expect(colors({ theme: 'dark' })).toEqual([theme.map.labelDarkText, theme.map.labelDarkHalo]);
    expect(colors({ theme: 'light' })).toEqual([theme.map.labelLightText, theme.map.labelLightHalo]);
    expect(colors({ theme: 'light', base: 'satellite' })).toEqual([theme.map.labelSatText, theme.map.labelSatHalo]);
  });

  it('lifts the dark style colours and leaves the light style alone', () => {
    const water = (t: MapPrefs['theme']) => layer(buildStyle(BASE, { ...DEFAULT_PREFS, theme: t }, NO_OVERLAY, []), 'water')?.paint?.['fill-color'];
    expect(water('dark')).toBe(theme.map.darkWater);
    expect(water('light')).toBeUndefined();
  });

  it('does not change the fetched style', () => {
    const before = JSON.stringify(BASE);
    buildStyle(BASE, { view: '3d', theme: 'dark', base: 'satellite', streets: 'hide', lang: 'uk' }, NO_OVERLAY, []);
    expect(JSON.stringify(BASE)).toBe(before);
  });

  it('puts imagery above the background and hides fills in satellite', () => {
    const s = buildStyle(BASE, { ...DEFAULT_PREFS, base: 'satellite' }, NO_OVERLAY, []);
    expect(ids(s).indexOf('svy-sat')).toBe(1);
    expect(layer(s, 'water')?.layout?.visibility).toBe('none');
    expect(layer(s, 'natural_earth')?.layout?.visibility).toBe('none');
    expect(layer(s, 'road')?.layout?.visibility).toBeUndefined();
    expect(ids(buildStyle(BASE, DEFAULT_PREFS, NO_OVERLAY, []))).not.toContain('svy-sat');
  });

  it('replaces 3D buildings with ours, below the labels, and adds terrain in 3D', () => {
    const flat = buildStyle(BASE, DEFAULT_PREFS, NO_OVERLAY, []);
    expect(ids(flat)).not.toContain('building-3d');
    expect(layer(flat, BUILDINGS_3D)?.layout?.visibility).toBe('none');
    expect(flat.terrain).toBeUndefined();
    const s3 = buildStyle(BASE, { ...DEFAULT_PREFS, view: '3d' }, NO_OVERLAY, []);
    expect(layer(s3, BUILDINGS_3D)?.layout?.visibility).toBe('visible');
    expect(ids(s3).indexOf(BUILDINGS_3D)).toBeLessThan(ids(s3).indexOf('shield'));
    expect(s3.terrain).toMatchObject({ source: DEM_SOURCE });
  });

  it('draws the SVY overlay on top', () => {
    const s = buildStyle(BASE, DEFAULT_PREFS, NO_OVERLAY, []);
    expect(ids(s).slice(-7)).toEqual(['svy-track', 'svy-aps', 'svy-ap-groups', 'svy-ap-count', 'svy-ap-sel', 'svy-marks', 'svy-here']);
  });

  it('groups overlapping APs, coloured by the strongest, with the count drawn as an image', () => {
    const s = buildStyle(BASE, DEFAULT_PREFS, NO_OVERLAY, []);
    expect(s.sources[OVERLAY_SOURCES.aps]).toMatchObject({
      type: 'geojson', cluster: true, clusterRadius: GROUP_RADIUS_PX, clusterProperties: { best: ['max', ['get', 'rssi']] },
    });
    expect(s.sources[OVERLAY_SOURCES.apSel]).not.toHaveProperty('cluster');
    expect(layer(s, 'svy-ap-count')?.layout?.['icon-image']).toEqual(['concat', 'svy-count-', ['get', 'point_count_abbreviated']]);
    expect(layer(s, 'svy-aps')?.filter).toEqual(['!', ['has', 'point_count']]);
    expect(layer(s, 'svy-ap-groups')?.paint?.['circle-color']).toEqual(
      ['step', ['get', 'best'], theme.colors.err, -82, theme.colors.caution, -72, theme.colors.warn, -60, theme.colors.ok],
    );
  });

  it('builds overlay GeoJSON in lon/lat with the selected AP kept out of the groups', () => {
    const o = overlayData({ aps: [ap('a', 50, 30), ap('b', 51, 31)], track: [[50, 30], [51, 31]], here: { pos: [50, 30], stale: true } }, 'a');
    expect(o.aps.features.map((f) => f.properties.bssid)).toEqual(['b']);
    expect(o.aps.features[0]?.properties.rssi).toBe(-50);
    expect(o.apSel.features.map((f) => f.properties.bssid)).toEqual(['a']);
    expect(o.apSel.features[0]?.geometry.coordinates).toEqual([30, 50]);
    expect(o.track.features[0]?.geometry.type).toBe('LineString');
    expect(o.here.features[0]?.properties.stale).toBe(true);
  });
});

describe('rssi bands', () => {
  it('keeps the band edges', () => {
    const c = theme.colors;
    expect([-50, -60, -61, -72, -73, -82, -83, -95].map(rssiColor)).toEqual([c.ok, c.ok, c.warn, c.warn, c.caution, c.caution, c.err, c.err]);
    expect(rssiBands().map((b) => b.min)).toEqual([-60, -72, -82]);
  });
});
