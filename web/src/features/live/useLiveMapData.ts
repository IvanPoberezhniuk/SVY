import { useMemo } from 'react';

import type { LatLon } from '@/core/survey/aggregate';
import type { MapData } from '@/features/map';
import { store, useLive, useStatus } from '@/store';

/** APs, the valid-fix track and "you are here", rebuilt only when they change. */
export function useLiveMapData(): MapData {
  const apsRev = useLive(['aps'], (s) => s.rev('aps'));
  const trackRev = useLive(['track'], (s) => s.rev('track'));
  const gps = useStatus()?.gps ?? null;

  // The store mutates its Map/array in place; the revision is the change signal.
  const aps = useMemo(() => [...store.aps.values()], [apsRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const track = useMemo(
    () => store.track.filter((p) => p[3] === 1).map((p) => [p[0], p[1]] as LatLon),
    [trackRev], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const lat = gps?.has_position ? gps.lat : null;
  const lon = gps?.has_position ? gps.lon : null;
  const stale = gps?.status !== 'fix';
  const here = useMemo(
    () => (lat !== null && lon !== null ? { pos: [lat, lon] as LatLon, stale } : null),
    [lat, lon, stale],
  );

  return useMemo(() => ({ aps, track, here }), [aps, track, here]);
}
