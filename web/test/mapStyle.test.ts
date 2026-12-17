import { describe, expect, it } from 'vitest';

import { DEFAULT_PREFS, parsePrefs, resolveLang, type MapPrefs } from '@/features/map/mapPrefs';
import { BUILDINGS_3D, buildStyle, DEM_SOURCE, labelExpr, overlayData, type StyleJson } from '@/features/map/backends/style';
import type { ApRow } from '@/core/survey/aggregate';
import { theme } from '@/theme';

describe('map prefs', () => {
  it('falls back to defaults on bad input', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('[1]')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"view":"4d","theme":"light","lang":"xx"}')).toEqual({ ...DEFAULT_PREFS, theme: 'light' });
  });

  it('keeps valid fields', () => {
    const p: MapPrefs = { view: '3d', theme: 'light', base: 'satellite', lang: 'uk' };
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
    { id: 'city', type: 'symbol', source: 'openmaptiles', layout: { 'text-field': NAME_TF } },
  ],
};
const ap = (bssid: string, lat: number, lon: number): ApRow => ({ bssid, rssi: -50, est: [lat, lon], best: null } as unknown as ApRow);
const NO_OVERLAY = overlayData({ aps: [], track: [] }, null);
const ids = (s: StyleJson): string[] => s.layers.map((l) => l.id);
const layer = (s: StyleJson, id: string) => s.layers.find((l) => l.id === id);

describe('map style', () => {
  it('relabels name layers only', () => {
    const s = buildStyle(BASE, { ...DEFAULT_PREFS, lang: 'en' }, NO_OVERLAY, []);
    expect(layer(s, 'city')?.layout?.['text-field']).toEqual(labelExpr('en'));
    expect(layer(s, 'shield')?.layout?.['text-field']).toEqual(['to-string', ['get', 'ref']]);
    expect(labelExpr('en')).toEqual(['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]);
    expect(labelExpr('uk')).toEqual(['coalesce', ['get', 'name:uk'], ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]);
    expect(buildStyle(BASE, { ...DEFAULT_PREFS, lang: 'local' }, NO_OVERLAY, []).layers.find((l) => l.id === 'city')?.layout?.['text-field']).toEqual(['get', 'name']);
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
    buildStyle(BASE, { view: '3d', theme: 'dark', base: 'satellite', lang: 'uk' }, NO_OVERLAY, []);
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
    expect(ids(s).slice(-4)).toEqual(['svy-track', 'svy-aps', 'svy-marks', 'svy-here']);
  });

  it('builds overlay GeoJSON in lon/lat with the selected AP last', () => {
    const o = overlayData({ aps: [ap('a', 50, 30), ap('b', 51, 31)], track: [[50, 30], [51, 31]], here: { pos: [50, 30], stale: true } }, 'a');
    expect(o.aps.features.map((f) => f.properties.bssid)).toEqual(['b', 'a']);
    expect(o.aps.features[1]?.properties.sel).toBe(true);
    expect(o.aps.features[1]?.geometry.coordinates).toEqual([30, 50]);
    expect(o.track.features[0]?.geometry.type).toBe('LineString');
    expect(o.here.features[0]?.properties.stale).toBe(true);
  });
});
