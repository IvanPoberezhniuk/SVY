import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { api, type SessionInfo } from '@/core/api';
import { useLink } from '@/store';
import { errMsg } from '@/shared/lib/errors';

export type SessionList =
  | { kind: 'unavailable'; reason: string }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; sessions: SessionInfo[] };

/** Session files on the payload (USB only); loads again on each new link. */
export function useSessions(active: boolean) {
  const { link, full } = useLink();
  const q = useQuery({
    queryKey: ['sessions', link],
    queryFn: async () => (await api.sessions()).sessions,
    enabled: full,
  });

  const refresh = async (): Promise<void> => {
    if (full) await q.refetch();
  };

  // Also refresh each time the tab is shown again (a session may have closed).
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current && active) void refresh();
    mounted.current = true;
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  let list: SessionList;
  if (!full) {
    list = {
      kind: 'unavailable',
      reason: link === 'ble'
        ? 'Session files download over USB only. You can still open a downloaded .svy file below.'
        : 'Not connected.',
    };
  } else if (q.isError) list = { kind: 'error', message: errMsg(q.error) };
  else if (q.data) list = { kind: 'ok', sessions: q.data };
  else list = { kind: 'loading' };

  // A request to the payload is under way (first load or a refresh).
  const fetching = full && q.isFetching;

  return { list, fetching, refresh };
}
