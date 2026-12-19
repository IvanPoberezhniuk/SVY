import { useQuery } from '@tanstack/react-query';

import { api, ApiError } from '@/core/api';
import { decodeSky, type Sky } from '@/core/gnss';
import { useLink } from '@/store';
import { errMsg } from '@/shared/lib/errors';

export type SkyState =
  | { kind: 'usb_only' }
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; sky: Sky };

/** Firmware older than the sky route answers 404. */
const unsupported = (e: unknown): boolean => e instanceof ApiError && e.status === 404;

/** Polls GET /api/gps/sky once a second while the view is visible and the
 *  link carries the full API (USB or mock); stops for good on a 404. */
export function useSky(active: boolean, periodMs = 1000): SkyState {
  const { full, link } = useLink();
  const q = useQuery({
    queryKey: ['gps-sky', link],
    queryFn: async () => decodeSky(await api.gpsSky()),
    enabled: full && active,
    refetchInterval: (query) => (unsupported(query.state.error) ? false : periodMs),
  });

  if (!full) return { kind: 'usb_only' };
  if (q.isError) return unsupported(q.error) ? { kind: 'unsupported' } : { kind: 'error', message: errMsg(q.error) };
  return q.data ? { kind: 'ok', sky: q.data } : { kind: 'loading' };
}
