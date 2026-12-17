import { useCallback, useEffect, useRef, useState } from 'react';

import { api, type SessionInfo } from '@/core/api';
import { useLink, useOnLinkSettled } from '@/store';
import { errMsg } from '@/shared/lib/errors';

export type SessionList =
  | { kind: 'unavailable'; reason: string }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; sessions: SessionInfo[] };

/** Session files on the payload (USB only); reloads when the link settles. */
export function useSessions(active: boolean) {
  const { link, full } = useLink();
  const [list, setList] = useState<SessionList>({ kind: 'loading' });

  const refresh = useCallback(async (): Promise<void> => {
    if (!full) {
      setList({
        kind: 'unavailable',
        reason: link === 'ble'
          ? 'Session files download over USB only. You can still open a downloaded .svy file below.'
          : 'Not connected.',
      });
      return;
    }
    try {
      const { sessions } = await api.sessions();
      setList({ kind: 'ok', sessions });
    } catch (e) {
      setList({ kind: 'error', message: errMsg(e) });
    }
  }, [full, link]);

  useOnLinkSettled(() => void refresh());
  // Also refresh each time the tab is shown again (a session may have closed).
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current && active) void refresh();
    mounted.current = true;
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  return { list, refresh };
}
