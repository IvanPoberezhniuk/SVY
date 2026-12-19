import type { SessionState } from '../crypto/session';

/** How the decoder ended, reported like tools/svy.py. */
export const SVY_STATE_TEXT: Record<SessionState, string> = {
  closed: 'complete',
  open: 'open (still recording or power was cut) — all flushed chunks verified',
  truncated: 'truncated — records up to the cut verified',
  auth_failed: 'authentication failed — file damaged or tampered after the records shown',
  malformed: 'malformed',
};
