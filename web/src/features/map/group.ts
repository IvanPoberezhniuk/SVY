// Screen-space grouping for the offline canvas map: markers that would
// overlap become one numbered circle. Greedy, O(points × groups): fine for a
// few thousand APs per frame. MapLibre does the same with its own clustering.

export interface PxItem {
  id: string;
  x: number;
  y: number;
  rssi: number;
}

export interface PxGroup {
  /** Centre: the mean of its points, px. */
  x: number;
  y: number;
  ids: string[];
  /** Strongest RSSI in the group, dBm. */
  best: number;
}

/** Each point joins the first group whose centre is within `r` px, or starts one. */
export function groupPx(items: readonly PxItem[], r: number): PxGroup[] {
  const groups: (PxGroup & { sx: number; sy: number })[] = [];
  for (const it of items) {
    const g = groups.find((c) => Math.hypot(c.x - it.x, c.y - it.y) <= r);
    if (!g) {
      groups.push({ x: it.x, y: it.y, sx: it.x, sy: it.y, ids: [it.id], best: it.rssi });
      continue;
    }
    g.ids.push(it.id);
    g.sx += it.x;
    g.sy += it.y;
    g.x = g.sx / g.ids.length;
    g.y = g.sy / g.ids.length;
    g.best = Math.max(g.best, it.rssi);
  }
  return groups.map(({ x, y, ids, best }) => ({ x, y, ids, best }));
}
