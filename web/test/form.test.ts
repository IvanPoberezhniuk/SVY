import { createElement, Fragment } from 'react';
import { describe, expect, it } from 'vitest';

import { collectOptions, isFilled, shouldShrink, textOf } from '../src/shared/ui/form/form-logic';

const item = (value: unknown, label: string, disabled?: boolean) => createElement('div', { key: String(value), value, disabled }, label);

describe('form logic', () => {
  it('isFilled follows MUI', () => {
    expect(isFilled('')).toBe(false);
    expect(isFilled(undefined)).toBe(false);
    expect(isFilled(null)).toBe(false);
    expect(isFilled([])).toBe(false);
    expect(isFilled('a')).toBe(true);
    expect(isFilled(0)).toBe(true);
  });

  it('label shrinks when focused, filled or adorned; shrink prop wins', () => {
    const base = { focused: false, filled: false, startAdornment: false };
    expect(shouldShrink(base)).toBe(false);
    expect(shouldShrink({ ...base, focused: true })).toBe(true);
    expect(shouldShrink({ ...base, filled: true })).toBe(true);
    expect(shouldShrink({ ...base, startAdornment: true })).toBe(true);
    expect(shouldShrink({ ...base, focused: true, shrink: false })).toBe(false);
    expect(shouldShrink({ ...base, shrink: true })).toBe(true);
  });

  it('collectOptions reads children with a value, skips the rest', () => {
    const opts = collectOptions<string | number>([item('a', 'A'), 'text', null, item(2, 'Two', true), createElement('hr')]);
    expect(opts).toEqual([
      { value: 'a', label: 'A', disabled: false },
      { value: 2, label: 'Two', disabled: true },
    ]);
  });

  it('textOf flattens nested labels', () => {
    expect(textOf(createElement(Fragment, null, 'pass', createElement('b', null, 'ive'), 1))).toBe('passive1');
    expect(textOf(null)).toBe('');
  });
});
