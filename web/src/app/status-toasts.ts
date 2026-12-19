// Which status changes deserve a toast: the ones the user did not cause and
// should know about on any screen. Everything else stays in the Events card
// (core/status-events.ts). Pure; hooks/use-status-toasts.ts shows them.

import type { GpsStatus, RecState, Status } from '@/core/api';
import type { ToastKind } from '@/shared/ui';

export interface StatusToast { kind: ToastKind; text: string }

/** Why a recording ended by itself. `off` is missing: that is a user's stop. */
const STOPPED: Partial<Record<RecState, string>> = {
  full: 'storage full', error: 'recorder error', no_key: 'no owner key on the payload', no_time: 'no GPS time',
};

const GPS_LOST: Partial<Record<GpsStatus, string>> = {
  stale: 'GPS fix lost while recording', no_fix: 'GPS fix lost while recording', not_present: 'GPS not responding while recording',
};

/** Feed it every status (null = new connection); it returns what to show.
 *  The first status of a connection is only the baseline. */
export function statusWatch(): (s: Status | null) => StatusToast[] {
  let prev: Status | null = null;
  /** A lost fix was reported, so its return is news too. */
  let gpsLost = false;

  return (next) => {
    const p = prev;
    prev = next;
    if (p === null || next === null) {
      gpsLost = false;
      return [];
    }
    const wasRec = p.rec.state === 'recording';
    const rec = next.rec.state === 'recording';

    // BLE statuses carry no uptime. A reboot explains every other change.
    if (!next.partial && !p.partial && next.uptime_ms < p.uptime_ms) {
      gpsLost = false;
      return [{ kind: 'error', text: wasRec ? 'payload rebooted while recording' : 'payload rebooted' }];
    }

    const out: StatusToast[] = [];
    const why = STOPPED[next.rec.state];
    if (wasRec && why) out.push({ kind: 'error', text: `recording stopped: ${why}` });

    const lost = GPS_LOST[next.gps.status];
    if (wasRec && rec && lost && p.gps.status === 'fix') {
      gpsLost = true;
      out.push({ kind: 'warn', text: lost });
    } else if (gpsLost && next.gps.status === 'fix') {
      gpsLost = false;
      if (rec) out.push({ kind: 'success', text: 'GPS fix is back' });
    }

    if (next.survey.full && !p.survey.full) out.push({ kind: 'warn', text: 'AP table full' });
    return out;
  };
}
