// HUD session clock (clockStr in src/features/hud/hud-model.ts).

import { describe, expect, it } from 'vitest';

import { clockStr } from '@/features/hud/hud-model';

describe('clockStr', () => {
  it('formats HH:MM:SS', () => {
    expect(clockStr(0)).toBe('00:00:00');
    expect(clockStr(59.9)).toBe('00:00:59');
    expect(clockStr(754)).toBe('00:12:34');
    expect(clockStr(3600 * 5 + 61)).toBe('05:01:01');
    expect(clockStr(3600 * 123)).toBe('123:00:00');
    expect(clockStr(-3)).toBe('00:00:00');
  });
});
