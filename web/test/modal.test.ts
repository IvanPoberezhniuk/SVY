import { describe, expect, it } from 'vitest';

import { acceptModal, cancelModal, modalState, onModal, openConfirm, openPrompt } from '../src/shared/ui/modal/modal';

describe('modal queue', () => {
  it('confirm resolves true on accept, false on cancel', async () => {
    const a = openConfirm({ title: 'a' });
    expect(modalState()?.id).toBe(a.id);
    acceptModal(a.id);
    await expect(a.result).resolves.toBe(true);

    const b = openConfirm({ title: 'b' });
    cancelModal(b.id);
    await expect(b.result).resolves.toBe(false);
    expect(modalState()).toBeNull();
  });

  it('prompt resolves the text on accept, null on cancel', async () => {
    const a = openPrompt({ title: 'pass', inputType: 'password' });
    acceptModal(a.id, 'secret');
    await expect(a.result).resolves.toBe('secret');

    const b = openPrompt({ title: 'pass' });
    cancelModal(b.id);
    await expect(b.result).resolves.toBeNull();
  });

  it('shows requests one at a time, in order', async () => {
    const a = openConfirm({ title: 'a' });
    const b = openPrompt({ title: 'b' });
    expect(modalState()?.title).toBe('a');
    acceptModal(a.id);
    expect(modalState()?.title).toBe('b');
    acceptModal(b.id, 'x');
    await expect(Promise.all([a.result, b.result])).resolves.toEqual([true, 'x']);
    expect(modalState()).toBeNull();
  });

  it('cancels a queued request without touching the shown one', async () => {
    const a = openConfirm({ title: 'a' });
    const b = openConfirm({ title: 'b' });
    cancelModal(b.id);
    await expect(b.result).resolves.toBe(false);
    expect(modalState()?.id).toBe(a.id);
    cancelModal(a.id);
    await a.result;
  });

  it('ignores answers for unknown or settled ids and notifies listeners on change', async () => {
    let calls = 0;
    const off = onModal(() => calls++);
    const a = openConfirm({ title: 'a' });
    acceptModal(a.id);
    acceptModal(a.id);
    cancelModal(a.id + 1000);
    off();
    await expect(a.result).resolves.toBe(true);
    expect(calls).toBe(2); // shown, then hidden
  });
});
