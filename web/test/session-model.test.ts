// Session viewer header text (src/features/sessions/session-model.ts).

import { describe, expect, it } from 'vitest';

import type { Session } from '@/core/crypto/session';
import type { SessionInfo } from '@/core/api';
import { needsNotice, pendingMeta, sessionMeta, STATE_CHIP } from '@/features/sessions/session-model';

function session(over: Partial<Session> = {}, createdUnix = 1797596818): Session {
  return {
    header: { sessionId: 20, createdUnix } as Session['header'],
    records: new Array(889).fill(null) as Session['records'],
    chunks: 59, state: 'open', detail: '', ...over,
  };
}

describe('session header', () => {
  it('builds the meta line: time, counts, file', () => {
    expect(sessionMeta(session(), 3, '000020.svy')).toBe('2026-12-18 12:26:58Z · 889 records · 3 APs · 59 chunks · 000020.svy');
    expect(sessionMeta(session({ records: [], chunks: 1 }, 0), 1, 'x.svy')).toBe('started before GPS time · 0 records · 1 AP · 1 chunk · x.svy');
  });

  it('labels the state chip and asks for a notice only when it matters', () => {
    expect(STATE_CHIP.closed).toBe('complete');
    expect(needsNotice('open')).toBe(false);
    expect(needsNotice('closed')).toBe(false);
    expect(needsNotice('truncated')).toBe(true);
    expect(needsNotice('open', 'chunk 3 cut short')).toBe(true);
  });
});

describe('pendingMeta', () => {
  const si = { id: 23, bytes: 29082 } as SessionInfo;
  it('says why the session is not shown', () => {
    expect(pendingMeta({ kind: 'loading' }, 23)).toEqual({ tone: 'muted', text: 'loading sessions…' });
    expect(pendingMeta({ kind: 'error', message: 'timeout' }, 23).tone).toBe('err');
    expect(pendingMeta({ kind: 'ok', sessions: [] }, 23)).toEqual({ tone: 'caution', text: 'Session #23 is not on the payload.' });
    expect(pendingMeta({ kind: 'ok', sessions: [si] }, 23).text).toMatch(/ · encrypted$/);
  });
});
