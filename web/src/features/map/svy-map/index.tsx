// Map of APs and the track. MapLibre GL with OpenFreeMap vector tiles when
// the style loads within 3 s; otherwise (or without WebGL) the canvas
// fallback. The backends are imperative; this component owns their lifecycle
// and feeds them props and the map prefs (useMapPrefs). maplibre-gl and its
// CSS are loaded only when the online map is reachable. The selected AP
// gets an info card (ApCard), rendered here and pinned by the backend; a
// group of APs at one spot gets a list (GroupCard) in the same place.

import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';

import { apPos } from '@/core/survey/aggregate';

import { Button } from '@/shared/ui';
import { cx } from '@/shared/lib/cx';
import { useAccent } from '@/theme';

import { ApCard } from '../ap-card';
import { GroupCard } from '../group-card';
import { CanvasBackend } from '../backends/canvas';
import { MapLibreBackend } from '../backends/maplibre';
import { probeTiles } from '../backends/tiles';
import { useMapPrefs } from '../map-prefs';
import type { MapBackend, MapData, MapEvents } from '../map.types';
import s from './svy-map.module.css';

export interface MapHandle {
  fit(): void;
  /** Centre on the AP and zoom in (table row double-click). */
  zoomTo(bssid: string): void;
}

interface Props {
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

type Kind = 'probing' | 'online' | 'canvas';

export function SvyMap({ data, selected, onPick, variant = 'fill', idle = false, follow = false, ref }: Props) {
  const [kind, setKind] = useState<Kind>('probing');
  const prefs = useMapPrefs();
  const accent = useAccent();
  const host = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement & HTMLCanvasElement>(null);
  const backend = useRef<MapBackend | null>(null);
  // The backend calls back long after render; it always reaches the latest onPick.
  const pickRef = useRef(onPick);
  const selRef = useRef(selected);
  useLayoutEffect(() => {
    pickRef.current = onPick;
    selRef.current = selected;
  });

  // Info card: the backend pins cardEl above the selected AP. Its × hides it
  // for that AP only; the highlight stays, picking it on the map reopens it.
  const [cardEl] = useState(() => document.createElement('div'));
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const selAp = selected ? data.aps.find((a) => a.bssid === selected) : undefined;
  // A group list stays open until a pick, its ×, or the selection changing
  // (table row); it drops APs that left the data and closes when none remain.
  const [group, setGroup] = useState<{ ids: string[]; sel: string | null } | null>(null);
  const groupAps = group && group.sel === selected ? data.aps.filter((a) => group.ids.includes(a.bssid) && apPos(a) !== null) : [];
  const anchor = groupAps.length > 0 ? groupAps[0]!.bssid
    : selAp !== undefined && apPos(selAp) !== null && closedFor !== selected ? selAp.bssid
    : null;
  const cardTarget = anchor ? cardEl : null;

  const prime = useEffectEvent((b: MapBackend) => {
    b.setPrefs?.(prefs);
    b.set(data);
    b.select(selected);
    b.setCard(cardTarget, anchor);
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
    const on: MapEvents = {
      onPick: (bssid) => {
        setClosedFor(null);
        setGroup(null);
        pickRef.current(bssid);
      },
      onGroup: (ids) => setGroup({ ids, sel: selRef.current }),
    };
    const attach = (x: MapBackend): void => {
      b = x;
      backend.current = x;
      prime(x);
    };
    if (kind === 'canvas') attach(new CanvasBackend(el, on));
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
            attach(new MapLibreBackend(ml, el, on));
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
  const herePos = data.here?.pos;
  useEffect(() => {
    if (follow && herePos) backend.current?.centerOn?.(herePos);
  }, [follow, herePos]);
  useEffect(() => backend.current?.setPrefs?.(prefs), [prefs]);
  useEffect(() => backend.current?.setCard(cardTarget, anchor), [cardTarget, anchor]);
  // Colour theme change: the style (track, markers) and the marker colours
  // baked into the overlay data are rebuilt; the canvas redraws.
  const restyle = useEffectEvent(() => {
    backend.current?.setPrefs?.(prefs);
    backend.current?.set(data);
  });
  useEffect(() => restyle(), [accent]);

  // Both backends need to know when their box changes size
  // (drawer opens, tab becomes visible, window resizes).
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => backend.current?.resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    fit: () => backend.current?.fit(),
    zoomTo: (bssid) => backend.current?.zoomTo(bssid),
  }), []);

  const zoomBy = (f: number): void => {
    const b = backend.current;
    if (b instanceof CanvasBackend) b.zoom(f);
  };

  return (
    <div ref={host} className={cx(s.map, s[variant], idle && s.idle)}>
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
      {kind !== 'online' && <div className={s.badge}>{kind === 'probing' ? 'map…' : 'offline map'}</div>}
      {groupAps.length > 0
        ? createPortal(
          <GroupCard
            aps={groupAps}
            onPick={(b) => {
              setGroup(null);
              setClosedFor(null);
              onPick(b);
            }}
            onClose={() => setGroup(null)}
          />,
          cardEl,
        )
        : selAp && createPortal(<ApCard ap={selAp} onClose={() => setClosedFor(selected)} />, cardEl)}
    </div>
  );
}
