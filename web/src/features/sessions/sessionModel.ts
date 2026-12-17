import { type LatLon, aggregate } from '@/core/survey/aggregate';
import { lat, lon, posValid, REC_MARK, REC_TRACK } from '@/core/crypto/record';
import type { Session } from '@/core/crypto/session';
import type { Tone } from '@/shared/ui';
import type { MapData } from '@/features/map';

/** How the decoder ended, reported like tools/svy.py. */
export const STATE_TEXT: Record<Session['state'], [Tone, string]> = {
  closed: ['ok', 'complete'],
  open: ['warn', 'open (still recording or power was cut) — all flushed chunks verified'],
  truncated: ['caution', 'truncated — records up to the cut verified'],
  auth_failed: ['err', 'authentication failed — file damaged or tampered after the records shown'],
  malformed: ['err', 'malformed'],
};

export const sessionFileName = (id: number): string => `${String(id).padStart(6, '0')}.svy`;

export function sessionMapData(s: Session): MapData {
  const pts = (type: number): LatLon[] =>
    s.records.filter((r) => r.type === type && posValid(r)).map((r) => [lat(r), lon(r)] as LatLon);
  return { aps: aggregate(s.records), track: pts(REC_TRACK), marks: pts(REC_MARK) };
}
