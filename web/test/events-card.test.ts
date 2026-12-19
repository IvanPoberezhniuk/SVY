import { describe, expect, it } from 'vitest';

import { alignArrows } from '@/features/status/events-card/events-card.helpers';

describe('alignArrows', () => {
  it('puts every arrow in one column', () => {
    expect(alignArrows([
      'link connecting -> connected',
      'GPS no fix -> fix',
      'recording off -> no_key',
    ])).toEqual([
      'link connecting -> connected',
      'GPS      no fix -> fix',
      'recording   off -> no_key',
    ]);
  });

  it('leaves other text alone', () => {
    const texts = ['scanner started', 'satellites  9', 'link error: a -> b'];
    expect(alignArrows(texts)).toEqual(texts);
  });
});
