// The owner-key popover (key-gate.ts): placed by Floating UI next to the
// button that asked, closed by Escape or a press outside it. Holds a drop
// zone for a .svykey (FileDropZone: drop or press to pick) and the
// passphrase. The private key only goes to memory and this phone's
// localStorage (encrypted), never to the payload (CLAUDE.md rule 2).
// KeyForm is also used inline (a locked #sessions/<id> page).

import { useSyncExternalStore } from 'react';

import { gateState, onGate } from '../key-gate';

import { KeyPopover } from './components/key-popover';

export function KeyGateHost() {
  const req = useSyncExternalStore(onGate, gateState);
  return req ? <KeyPopover key={req.id} req={req} /> : null;
}
