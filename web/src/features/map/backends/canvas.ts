// Offline fallback: local equirectangular projection around the view centre,
// pan / pinch / wheel zoom, grid and scale bar. Needs no network.

import { apPos, type LatLon } from '@/core/survey/aggregate';
import { rssiColor, theme } from '@/theme';

import { boundsPoints, type MapBackend, type MapData } from '../types';

const C = theme.colors;
const M_PER_DEG_LAT = 110574;
/** Kept above the bottom 56 px, where the live view's drawer handle sits. */
const SCALE_BAR_BOTTOM = 64;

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

  constructor(private canvas: HTMLCanvasElement, private onPick: (bssid: string) => void) {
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
        if (this.pinch > 0 && d > 0) this.mPerPx *= this.pinch / d;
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
      this.mPerPx *= e.deltaY > 0 ? 1.25 : 0.8;
      this.schedule();
    }, { passive: false });
  }

  /** f < 1 zooms in. */
  zoom(f: number): void {
    this.mPerPx = Math.min(Math.max(this.mPerPx * f, 0.05), 20000);
    this.draw();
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

  resize(): void {
    this.draw();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.off.forEach((f) => f());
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

  private pick(x: number, y: number): void {
    let best: string | null = null;
    let bestD = 24;
    for (const ap of this.data.aps) {
      const p = apPos(ap);
      if (!p) continue;
      const [px, py] = this.toPx(p);
      const d = Math.hypot(px - x, py - y);
      if (d < bestD) {
        bestD = d;
        best = ap.bssid;
      }
    }
    if (best) this.onPick(best);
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

    if (this.data.track.length > 1) {
      g.strokeStyle = C.accent;
      g.lineWidth = 2;
      g.beginPath();
      this.data.track.forEach((p, i) => {
        const [x, y] = this.toPx(p);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
    }
    for (const ap of this.data.aps) {
      const p = apPos(ap);
      if (!p) continue;
      const [x, y] = this.toPx(p);
      if (x < -10 || y < -10 || x > w + 10 || y > hgt + 10) continue;
      const sel = ap.bssid === this.selected;
      g.fillStyle = rssiColor(ap.rssi);
      g.beginPath();
      g.arc(x, y, sel ? 8 : 4, 0, Math.PI * 2);
      g.fill();
      if (sel) {
        g.strokeStyle = C.markerRing;
        g.lineWidth = 2;
        g.stroke();
      }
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
