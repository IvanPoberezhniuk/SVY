// Map of APs and the track. MapLibre GL with OpenFreeMap vector tiles when
// the style loads within 3 s; otherwise (or without WebGL) the canvas
// fallback. The backends are imperative; this component owns their lifecycle
// and feeds them props and the map prefs (useMapPrefs). maplibre-gl and its
// CSS are loaded only when the online map is reachable.

import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';

import { Button } from '@/shared/ui';
import { cx } from '@/shared/lib/cx';

import { CanvasBackend } from './backends/canvas';
import { MapLibreBackend } from './backends/maplibre';
import { ATTRIBUTION } from './backends/style';
import { probeTiles } from './backends/tiles';
import { useMapPrefs } from './mapPrefs';
import type { MapBackend, MapData } from './types';
import s from './SvyMap.module.css';

export interface MapHandle {
  fit(): void;
}

interface Props {
  data: MapData;
  selected: string | null;
  onPick: (bssid: string) => void;
  /** `fill`: covers its positioned parent (live view); `panel`: bordered block (session viewer). */
  variant?: 'fill' | 'panel';
  ref?: Ref<MapHandle>;
}

type Kind = 'probing' | 'online' | 'canvas';

export function SvyMap({ data, selected, onPick, variant = 'fill', ref }: Props) {
  const [kind, setKind] = useState<Kind>('probing');
  const prefs = useMapPrefs();
  const host = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement & HTMLCanvasElement>(null);
  const backend = useRef<MapBackend | null>(null);
  // The backend calls back long after render; it always reaches the latest onPick.
  const pickRef = useRef(onPick);
  useLayoutEffect(() => {
    pickRef.current = onPick;
  });
  const prime = useEffectEvent((b: MapBackend) => {
    b.setPrefs?.(prefs);
    b.set(data);
    b.select(selected);
    b.fit();
  });

  useEffect(() => {
    let alive = true;
    void probeTiles().then((ok) => alive && setKind(ok ? 'online' : 'canvas'));
    return () => {
      alive = false;
    };
  }, []);

  // Create the backend once its element exists.
  useEffect(() => {
    const el = inner.current;
    if (kind === 'probing' || !el) return;
    let alive = true;
    let b: MapBackend | null = null;
    const pick = (bssid: string): void => pickRef.current(bssid);
    const attach = (x: MapBackend): void => {
      b = x;
      backend.current = x;
      prime(x);
    };
    if (kind === 'canvas') attach(new CanvasBackend(el, pick));
    else {
      void Promise.all([
        import('maplibre-gl'),
        import('maplibre-gl/dist/maplibre-gl.css'),
        // maplibre finds its worker next to its own file, which Vite moves
        // (dev pre-bundle, build hashing); give it the emitted URL instead.
        import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
      ]).then(
        ([ml, , worker]) => {
          if (!alive) return;
          try {
            ml.setWorkerUrl(worker.default);
            attach(new MapLibreBackend(ml, el, pick));
          } catch (e) {
            // No WebGL (or it failed to start): draw the offline map instead.
            console.warn('map: online map failed, using canvas', e);
            setKind('canvas');
          }
        },
        () => alive && setKind('canvas'),
      );
    }
    return () => {
      alive = false;
      b?.destroy();
      backend.current = null;
    };
  }, [kind]);

  useEffect(() => backend.current?.set(data), [data]);
  useEffect(() => backend.current?.select(selected), [selected]);
  useEffect(() => backend.current?.setPrefs?.(prefs), [prefs]);

  // Both backends need to know when their box changes size
  // (drawer opens, tab becomes visible, window resizes).
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => backend.current?.resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({ fit: () => backend.current?.fit() }), []);

  const zoomBy = (f: number): void => {
    const b = backend.current;
    if (b instanceof CanvasBackend) b.zoom(f);
  };

  return (
    <div ref={host} className={cx(s.map, s[variant])}>
      {kind === 'online' && <div ref={inner} className={s.inner} />}
      {kind === 'canvas' && (
        <>
          <canvas ref={inner} className={s.inner} />
          <div className={s.zoom}>
            <Button iconOnly aria-label="zoom in" onClick={() => zoomBy(0.5)}>+</Button>
            <Button iconOnly aria-label="zoom out" onClick={() => zoomBy(2)}>−</Button>
          </div>
        </>
      )}
      <div className={s.badge}>{kind === 'probing' ? 'map…' : kind === 'online' ? ATTRIBUTION[prefs.base] : 'offline map'}</div>
    </div>
  );
}
