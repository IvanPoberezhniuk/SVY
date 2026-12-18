// Hash parsing (src/shared/hooks/use-hash.ts).

import { describe, expect, it } from 'vitest';

import { sessionIdFromHash, splitHash } from '@/shared/hooks/use-hash';

describe('hash', () => {
  it('splits the route from the rest', () => {
    expect(splitHash('#sessions/18')).toEqual({ head: 'sessions', sub: '18' });
    expect(splitHash('#live')).toEqual({ head: 'live', sub: null });
    expect(splitHash('')).toEqual({ head: '', sub: null });
    expect(splitHash('#sessions/')).toEqual({ head: 'sessions', sub: null });
  });

  it('reads a device session id', () => {
    expect(sessionIdFromHash('#sessions/18')).toBe(18);
    expect(sessionIdFromHash('#sessions')).toBeNull();
    expect(sessionIdFromHash('#sessions/abc')).toBeNull();
    expect(sessionIdFromHash('#status/18')).toBeNull();
  });
});
