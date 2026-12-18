import { useEffect, useState } from 'react';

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

/** Polls GET /api/gps/sky once a second while the view is visible and the
 *  link carries the full API (USB or mock). */
export function useSky(active: boolean, periodMs = 1000): SkyState {
  const { full, link } = useLink();
  const [state, setState] = useState<SkyState>({ kind: 'loading' });

  useEffect(() => {
    if (!full || !active) return undefined;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async (): Promise<void> => {
      try {
        const sky = decodeSky(await api.gpsSky());
        if (!stop) setState({ kind: 'ok', sky });
      } catch (e) {
        if (stop) return;
        // Firmware older than the sky route answers 404: stop polling.
        if (e instanceof ApiError && e.status === 404) return setState({ kind: 'unsupported' });
        setState({ kind: 'error', message: errMsg(e) });
      }
      if (!stop) timer = setTimeout(() => void poll(), periodMs);
    };
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [active, full, link, periodMs]);

  return full ? state : { kind: 'usb_only' };
}
