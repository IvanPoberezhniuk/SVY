import { cx } from '@/shared/lib/cx';

import s from '../../hud.module.css';

/** Record ring: always red. Off it is dim and empty; recording it blinks
 *  (like the record FAB on the map) with the session number inside. */
export function RecRing({ on, session }: { on: boolean; session: number }) {
  const n = String(session);
  return (
    <span className={cx(s.recRing, on && s.recOn, on && n.length > 2 && s.recRingLong)} aria-hidden={!on}
      aria-label={on ? `session ${n}` : undefined} role={on ? 'img' : undefined}>
      {on ? n : null}
    </span>
  );
}
