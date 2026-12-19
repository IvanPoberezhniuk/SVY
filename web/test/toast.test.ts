import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_TOASTS, toast, toastState } from '../src/shared/ui/toast/toast';
import { toastInsets } from '../src/shared/ui/toast/toaster/toaster.helpers';
import { theme } from '../src/theme/theme';

const texts = () => toastState().map((t) => t.text);

describe('toast stack', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    toastState().forEach((t) => toast.dismiss(t.id));
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('keeps every message, oldest first, with its kind', () => {
    toast.info('a');
    toast.success('b');
    toast.warn('c');
    toast.error('d');
    expect(toastState().map((t) => [t.kind, t.text])).toEqual([['info', 'a'], ['success', 'b'], ['warn', 'c'], ['error', 'd']]);
  });

  it('error takes a thrown value and a prefix', () => {
    toast.error(new Error('boom'));
    toast.error(new Error('boom'), 'cannot open');
    expect(texts()).toEqual(['boom', 'cannot open: boom']);
  });

  it('refreshes the same message instead of repeating it', () => {
    const a = toast.info('a');
    expect(toast.info('a')).toBe(a);
    toast.warn('a');
    expect(toastState().map((t) => t.seq)).toEqual([1, 0]);
  });

  it('dismiss fades out, then removes; a repeat meanwhile is a new toast', () => {
    const a = toast.info('a');
    toast.dismiss(a);
    toast.dismiss(a);
    toast.dismiss(a + 1000);
    expect(toastState()[0]?.closing).toBe(true);
    const b = toast.info('a');
    expect(b).not.toBe(a);
    vi.advanceTimersByTime(theme.motion.popOutMs);
    expect(toastState().map((t) => t.id)).toEqual([b]);
  });

  it('drops the oldest past the cap', () => {
    for (let i = 0; i <= MAX_TOASTS; i++) toast.info(`n${i}`);
    expect(toastState()).toHaveLength(MAX_TOASTS);
    expect(texts()[0]).toBe('n1');
  });
});

describe('toast position', () => {
  const chrome = { top: { left: 0, right: 900, height: 60 }, bottom: { left: 200, right: 700, height: 64 } };

  it('rises above the tab bar only when it would run under it', () => {
    expect(toastInsets(chrome, 900, false)).toEqual({ top: 60, right: 0, bottom: 64 });
    expect(toastInsets(chrome, 1440, false).bottom).toBe(0);
  });

  it('clears the FAB column, also before the bars are measured', () => {
    expect(toastInsets({ top: null, bottom: null }, 1440, true)).toEqual({ top: 0, right: 58, bottom: 0 });
  });
});
