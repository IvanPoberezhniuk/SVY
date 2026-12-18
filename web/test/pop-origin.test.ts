import { describe, expect, it } from 'vitest';

import { popOrigin } from '@/shared/ui/pop';

describe('popOrigin', () => {
  it('grows from the edge facing the trigger', () => {
    expect(popOrigin('bottom-start')).toBe('left top');
    expect(popOrigin('bottom-end')).toBe('right top');
    expect(popOrigin('top-start')).toBe('left bottom');
    expect(popOrigin('top-end')).toBe('right bottom');
    expect(popOrigin('bottom')).toBe('center top');
    expect(popOrigin('top')).toBe('center bottom');
    expect(popOrigin('left')).toBe('right center');
    expect(popOrigin('right-start')).toBe('left top');
    expect(popOrigin('left-end')).toBe('right bottom');
  });
});
