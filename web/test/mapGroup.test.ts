import { describe, expect, it } from 'vitest';

import { groupPx } from '@/features/map/group';
import { cardShift } from '@/features/map/map.types';

const pt = (id: string, x: number, y: number, rssi = -70) => ({ id, x, y, rssi });

describe('groupPx', () => {
  it('returns no groups for no points', () => {
    expect(groupPx([], 14)).toEqual([]);
  });

  it('merges points within r, keeping the count and the strongest rssi', () => {
    const g = groupPx([pt('a', 0, 0, -80), pt('b', 5, 0, -55), pt('c', 0, 10, -90)], 14);
    expect(g).toHaveLength(1);
    expect(g[0]!.ids).toEqual(['a', 'b', 'c']);
    expect(g[0]!.best).toBe(-55);
  });

  it('keeps points farther than r apart', () => {
    const g = groupPx([pt('a', 0, 0), pt('b', 30, 0)], 14);
    expect(g.map((x) => x.ids)).toEqual([['a'], ['b']]);
  });

  it('centres a group on the mean of its points', () => {
    const [g] = groupPx([pt('a', 0, 0), pt('b', 10, 4)], 14);
    expect([g!.x, g!.y]).toEqual([5, 2]);
  });
});

describe('cardShift', () => {
  const rect = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h }) as DOMRect;
  const box = rect(0, 0, 800, 600);

  it('leaves a card that fits', () => {
    expect(cardShift(rect(100, 200, 200, 150), box)).toEqual([0, 0]);
  });

  it('moves a card off the top down below the HUD, and back in from the sides', () => {
    expect(cardShift(rect(100, -40, 200, 150), box)).toEqual([0, 104]);
    expect(cardShift(rect(-30, 200, 200, 150), box)).toEqual([42, 0]);
    expect(cardShift(rect(700, 200, 200, 150), box)).toEqual([-112, 0]);
  });
});
