// Offline fallback: local equirectangular projection around the view centre,
// pan / pinch / wheel zoom, grid and scale bar. Needs no network. APs that
// overlap on screen are drawn as one numbered group (group.ts).

import { apPos, type LatLon } from '@/core/survey/aggregate';
import { currentTheme, rssiColor, theme } from '@/theme';

import { groupPx, type PxGroup } from '../group';
import { boundsPoints, CARD_LIFT_PX, cardShift, GROUP_RADIUS_PX, type MapBackend, type MapData, type MapEvents } from '../map.types';

const M_PER_DEG_LAT = 110574;
/** Kept above the bottom 56 px, where the live view's drawer handle sits. */
const SCALE_BAR_BOTTOM = 64;
/** Deepest zoom, metres per pixel. */
const MIN_M_PER_PX = 0.05;
/** Widest zoom, metres per pixel. */
const MAX_M_PER_PX = 20000;
/** Click distance, px, within which overlapping dots at the deepest zoom
 *  count as clicked together: the selected dot's radius. */
const HIT_PX = 8;
/** Zoom a double-clicked table row zooms to, metres per pixel: about web
 *  mercator zoom 18 (FOCUS_ZOOM) at mid latitudes,
 *  156543 m/px × cos 45° / 2^18 ≈ 0.42 m/px. */
const FOCUS_M_PER_PX = 0.5;

export class CanvasBackend implements MapBackend {
  private data: MapData = { aps: [], track: [] };
  private center: LatLon = [0, 0];
  private mPerPx = 5;
  private fitted = false;
  private selected: string | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private moved = false;
  private raf = 0;
  private off: (() => void)[] = [];
  /** Info card element, placed over the canvas at the anchor AP on each draw. */
  private card: HTMLElement | null = null;
  private cardAt: string | null = null;
  /** Groups as last drawn (click targets); the selected AP is never in one. */
  private groups: PxGroup[] = [];

  constructor(private canvas: HTMLCanvasElement, private events: MapEvents) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void => {
      canvas.addEventListener(type, fn, opts);
      this.off.push(() => canvas.removeEventListener(type, fn, opts));
    };
    on('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      this.moved = false;
      this.pinch = this.pinchDist();
    });
    on('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      if (this.pointers.size === 1) {
        const dx = e.offsetX - p.x;
        const dy = e.offsetY - p.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.moved = true;
        this.pan(dx, dy);
      }
      p.x = e.offsetX;
      p.y = e.offsetY;
      if (this.pointers.size === 2) {
        const d = this.pinchDist();
        if (this.pinch > 0 && d > 0) this.setScale(this.mPerPx * (this.pinch / d));
        this.pinch = d;
        this.moved = true;
      }
      this.schedule();
    });
    on('pointerup', (e) => {
      if (this.pointers.size === 1 && !this.moved) this.pick(e.offsetX, e.offsetY);
      this.pointers.delete(e.pointerId);
      this.pinch = this.pinchDist();
    });
    on('pointercancel', (e) => this.pointers.delete(e.pointerId));
    on('wheel', (e) => {
      e.preventDefault();
      this.setScale(this.mPerPx * (e.deltaY > 0 ? 1.25 : 0.8));
      this.schedule();
    }, { passive: false });
  }

  /** f < 1 zooms in. */
  zoom(f: number): void {
    this.setScale(this.mPerPx * f);
    this.draw();
  }

  /** Buttons, wheel and pinch all stop at the deepest zoom. */
  private setScale(mPerPx: number): void {
    this.mPerPx = Math.min(Math.max(mPerPx, MIN_M_PER_PX), MAX_M_PER_PX);
  }

  /** At the deepest zoom nothing is grouped. */
  private atMaxZoom(): boolean {
    return this.mPerPx <= MIN_M_PER_PX * 1.001;
  }

  set(d: MapData): void {
    this.data = d;
    if (!this.fitted) this.fit();
    else this.schedule();
  }

  fit(): void {
    const pts = boundsPoints(this.data, apPos);
    if (pts.length === 0) {
      this.draw();
      return;
    }
    this.fitted = true;
    const lats = pts.map((p) => p[0]);
    const lons = pts.map((p) => p[1]);
    const [la0, la1, lo0, lo1] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
    this.center = [(la0 + la1) / 2, (lo0 + lo1) / 2];
    const w = Math.max(this.canvas.clientWidth - 60, 50);
    const hgt = Math.max(this.canvas.clientHeight - 60, 50);
    const spanX = (lo1 - lo0) * this.mPerDegLon();
    const spanY = (la1 - la0) * M_PER_DEG_LAT;
    this.mPerPx = Math.max(spanX / w, spanY / hgt, 0.5);
    this.draw();
  }

  select(bssid: string | null): void {
    this.selected = bssid;
    const ap = this.data.aps.find((a) => a.bssid === bssid);
    const p = ap ? apPos(ap) : null;
    if (p) this.center = p;
    this.draw();
  }

  zoomTo(bssid: string): void {
    const ap = this.data.aps.find((a) => a.bssid === bssid);
    const p = ap ? apPos(ap) : null;
    if (!p) return;
    this.center = p;
    this.mPerPx = Math.min(this.mPerPx, FOCUS_M_PER_PX);
    this.draw();
  }

  setCard(el: HTMLElement | null, anchor: string | null): void {
    const moved = anchor !== this.cardAt || el !== this.card;
    this.cardAt = anchor;
    if (el !== this.card) {
      this.card?.remove();
      this.card = el;
      if (el) {
        Object.assign(el.style, { position: 'absolute', left: '0', top: '0', zIndex: '1' });
        this.canvas.parentElement?.appendChild(el);
      }
    }
    this.draw();
    // Pan just enough for a newly opened card to fit on the map.
    if (moved && el && el.style.visibility !== 'hidden') {
      const [dx, dy] = cardShift(el.getBoundingClientRect(), this.canvas.getBoundingClientRect());
      if (dx !== 0 || dy !== 0) {
        this.pan(dx, dy);
        this.draw();
      }
    }
  }

  centerOn(pos: LatLon): void {
    this.center = pos;
    this.schedule();
  }

  resize(): void {
    this.draw();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.off.forEach((f) => f());
    this.card?.remove();
  }

  /** Bottom centre of the card above the anchor AP; hidden when the AP has
   *  no position or is outside the canvas. */
  private placeCard(w: number, hgt: number): void {
    const el = this.card;
    if (!el) return;
    const ap = this.cardAt ? this.data.aps.find((a) => a.bssid === this.cardAt) : undefined;
    const p = ap ? apPos(ap) : null;
    const [x, y] = p ? this.toPx(p) : [-1, -1];
    const on = p !== null && x >= 0 && y >= 0 && x <= w && y <= hgt;
    el.style.visibility = on ? '' : 'hidden';
    if (on) el.style.transform = `translate(${x}px, ${y - CARD_LIFT_PX}px) translate(-50%, -100%)`;
  }

  private pinchDist(): number {
    if (this.pointers.size !== 2) return 0;
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  }

  private schedule(): void {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.draw());
  }

  private mPerDegLon(): number {
    return 111320 * Math.cos((this.center[0] * Math.PI) / 180);
  }

  private toPx([la, lo]: LatLon): [number, number] {
    const x = ((lo - this.center[1]) * this.mPerDegLon()) / this.mPerPx + this.canvas.clientWidth / 2;
    const y = (-(la - this.center[0]) * M_PER_DEG_LAT) / this.mPerPx + this.canvas.clientHeight / 2;
    return [x, y];
  }

  private pan(dx: number, dy: number): void {
    this.center = [
      this.center[0] + (dy * this.mPerPx) / M_PER_DEG_LAT,
      this.center[1] - (dx * this.mPerPx) / this.mPerDegLon(),
    ];
  }

  /** Nearest marker within 24 px: the selected AP, a single AP or a group.
   *  At the deepest zoom several dots under the click (APs at one spot) are
   *  listed instead. */
  private pick(x: number, y: number): void {
    const sel = this.selected ? this.data.aps.find((a) => a.bssid === this.selected) : undefined;
    const sp = sel ? apPos(sel) : null;
    const cands: PxGroup[] = [...this.groups];
    if (sel && sp) {
      const [px, py] = this.toPx(sp);
      cands.push({ x: px, y: py, ids: [sel.bssid], best: sel.rssi });
    }
    const dist = (g: PxGroup): number => Math.hypot(g.x - x, g.y - y);
    if (this.atMaxZoom()) {
      const under = cands.filter((g) => dist(g) <= HIT_PX).flatMap((g) => g.ids);
      if (under.length > 1) {
        this.events.onGroup(under);
        return;
      }
    }
    let best: PxGroup | null = null;
    let bestD = 24;
    for (const g of cands) {
      const d = dist(g);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    if (!best) return;
    if (best.ids.length === 1) this.events.onPick(best.ids[0]!);
    else this.openGroup(best.ids);
  }

  /** Zoom in on the group far enough for it to split, at the deepest zoom
   *  at the latest (nothing is grouped there). */
  private openGroup(ids: string[]): void {
    const pts = ids.flatMap((id) => {
      const ap = this.data.aps.find((a) => a.bssid === id);
      const p = ap ? apPos(ap) : null;
      return p ? [p] : [];
    });
    if (pts.length === 0) return;
    const lat = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const lon = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    // Widest distance from the centre, metres.
    const kx = this.mPerDegLon();
    const spread = Math.max(...pts.map((p) => Math.hypot((p[0] - lat) * M_PER_DEG_LAT, (p[1] - lon) * kx)));
    this.center = [lat, lon];
    // Each AP lands at least a group radius from the centre, so they part.
    const target = spread / (GROUP_RADIUS_PX * 1.5);
    this.setScale(Math.min(this.mPerPx / 2, target));
    this.draw();
  }

  private draw(): void {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const hgt = c.clientHeight;
    if (w === 0 || hgt === 0) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hgt * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(hgt * dpr);
    }
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const C = currentTheme().colors;
    g.fillStyle = C.bgBase;
    g.fillRect(0, 0, w, hgt);

    // Grid every "nice" distance.
    const step = niceStep(this.mPerPx * 120);
    const stepPx = step / this.mPerPx;
    g.strokeStyle = C.border;
    g.lineWidth = 1;
    const ox = ((this.center[1] * this.mPerDegLon()) / this.mPerPx) % stepPx;
    const oy = ((this.center[0] * M_PER_DEG_LAT) / this.mPerPx) % stepPx;
    for (let x = w / 2 - ox; x < w; x += stepPx) line(g, x, 0, x, hgt);
    for (let x = w / 2 - ox - stepPx; x > 0; x -= stepPx) line(g, x, 0, x, hgt);
    for (let y = hgt / 2 + oy; y < hgt; y += stepPx) line(g, 0, y, w, y);
    for (let y = hgt / 2 + oy - stepPx; y > 0; y -= stepPx) line(g, 0, y, w, y);

    const ahead = this.data.trackAhead ?? [];
    if (ahead.length > 1) {
      g.save();
      g.strokeStyle = C.text;
      g.globalAlpha = 0.3;
      g.lineWidth = 2;
      g.beginPath();
      ahead.forEach((p, i) => {
        const [x, y] = this.toPx(p);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
      g.restore();
    }
    for (const track of [this.data.track, ...(this.data.tracks ?? [])]) {
      if (track.length < 2) continue;
      g.strokeStyle = C.accent;
      g.lineWidth = 2;
      g.beginPath();
      track.forEach((p, i) => {
        const [x, y] = this.toPx(p);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
    }
    // APs: overlapping ones as one numbered circle, the selected one alone on top.
    const items = [];
    let sel: [number, number, number] | null = null;
    for (const ap of this.data.aps) {
      const p = apPos(ap);
      if (!p) continue;
      const [x, y] = this.toPx(p);
      if (x < -20 || y < -20 || x > w + 20 || y > hgt + 20) continue;
      if (ap.bssid === this.selected) sel = [x, y, ap.rssi];
      else items.push({ id: ap.bssid, x, y, rssi: ap.rssi });
    }
    // Deepest zoom: every AP its own dot (radius < 0 merges nothing).
    this.groups = groupPx(items, this.atMaxZoom() ? -1 : GROUP_RADIUS_PX);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${theme.fontSize.sm} ${theme.font.mono}`;
    for (const grp of this.groups) {
      const n = grp.ids.length;
      g.fillStyle = rssiColor(grp.best);
      g.beginPath();
      g.arc(grp.x, grp.y, n === 1 ? 4 : n < 10 ? 10 : n < 100 ? 13 : 16, 0, Math.PI * 2);
      g.fill();
      if (n === 1) continue;
      g.strokeStyle = C.markerEdge;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = C.markerEdge;
      g.fillText(String(n), grp.x, grp.y + 0.5);
    }
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';
    if (sel) {
      g.fillStyle = rssiColor(sel[2]);
      g.strokeStyle = C.markerRing;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(sel[0], sel[1], 8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.strokeStyle = C.text;
    for (const m of this.data.marks ?? []) {
      const [x, y] = this.toPx(m);
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.stroke();
    }
    if (this.data.here) {
      const [x, y] = this.toPx(this.data.here.pos);
      g.fillStyle = this.data.here.stale ? C.markerStale : C.accent;
      g.strokeStyle = C.markerRing;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // Scale bar.
    g.strokeStyle = C.text;
    g.fillStyle = C.text;
    g.lineWidth = 2;
    const sy = hgt - SCALE_BAR_BOTTOM;
    line(g, 12, sy, 12 + stepPx, sy);
    g.font = `${theme.fontSize.xs} ${theme.font.mono}`;
    g.fillText(step >= 1000 ? `${step / 1000} km` : `${step} m`, 14, sy - 6);
    this.placeCard(w, hgt);
  }
}

function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

function niceStep(m: number): number {
  const p = 10 ** Math.floor(Math.log10(m));
  for (const f of [1, 2, 5, 10]) if (f * p >= m) return f * p;
  return 10 * p;
}
