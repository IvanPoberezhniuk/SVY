import { type LatLon, aggregate } from '@/core/survey/aggregate';
import { lat, lon, posValid, REC_MARK, REC_TRACK } from '@/core/crypto/record';
import type { Session } from '@/core/crypto/session';
import type { Tone } from '@/shared/ui';
import { bytesStr, utcStr } from '@/core/format';
import type { SessionList } from './hooks/use-sessions';
import type { MapData } from '@/features/map';

/** How the decoder ended, reported like tools/svy.py. */
export const STATE_TEXT: Record<Session['state'], [Tone, string]> = {
  closed: ['ok', 'complete'],
  open: ['warn', 'open (still recording or power was cut) — all flushed chunks verified'],
  truncated: ['caution', 'truncated — records up to the cut verified'],
  auth_failed: ['err', 'authentication failed — file damaged or tampered after the records shown'],
  malformed: ['err', 'malformed'],
};

/** Short label for the state chip next to the title. */
export const STATE_CHIP: Record<Session['state'], string> = {
  closed: 'complete', open: 'open', truncated: 'truncated', auth_failed: 'auth failed', malformed: 'malformed',
};

/** States worth a full-sentence notice under the header (open/closed: the chip is enough). */
export const needsNotice = (st: Session['state'], detail?: string | null): boolean =>
  !!detail || st === 'truncated' || st === 'auth_failed' || st === 'malformed';

/** One dim line: created time, counts, file name. */
export function sessionMeta(s: Session, apCount: number, fileName: string): string {
  const created = s.header.createdUnix ? utcStr(s.header.createdUnix) : 'started before GPS time';
  const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;
  return [created, plural(s.records.length, 'record'), `${apCount} AP${apCount === 1 ? '' : 's'}`, plural(s.chunks, 'chunk'), fileName].join(' · ');
}

export const sessionFileName = (id: number): string => `${String(id).padStart(6, '0')}.svy`;

export function sessionMapData(s: Session): MapData {
  const pts = (type: number): LatLon[] =>
    s.records.filter((r) => r.type === type && posValid(r)).map((r) => [lat(r), lon(r)] as LatLon);
  return { aps: aggregate(s.records), track: pts(REC_TRACK), marks: pts(REC_MARK) };
}

/** The header's meta line: why the session is not shown yet. */
export function pendingMeta(list: SessionList, id: number): { tone: Tone; text: string } {
  if (list.kind === 'unavailable') return { tone: 'muted', text: `${list.reason} Session #${id} opens over USB.` };
  if (list.kind === 'loading') return { tone: 'muted', text: 'loading sessions…' };
  if (list.kind === 'error') return { tone: 'err', text: `Cannot list sessions: ${list.message}` };
  const si = list.sessions.find((x) => x.id === id);
  if (!si) return { tone: 'caution', text: `Session #${id} is not on the payload.` };
  return { tone: 'muted', text: `${bytesStr(si.bytes)} · encrypted` };
}
