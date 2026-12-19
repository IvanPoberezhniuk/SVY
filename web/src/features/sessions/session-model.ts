import { type LatLon, aggregate, seenIn } from '@/core/survey/aggregate';
import { SVY_STATE_TEXT } from '@/core/survey/state-text';
import { surveyRecords, type Survey } from '@/core/survey/merge';
import { lat, lon, posValid, REC_MARK, REC_TRACK } from '@/core/crypto/record';
import type { Session } from '@/core/crypto/session';
import type { Tone } from '@/shared/ui';
import { bytesStr, utcDateStr, utcStr } from '@/core/format';
import type { SessionList } from './hooks/use-sessions';
import type { MapData } from '@/features/map';

/** How the decoder ended, reported like tools/svy.py. */
export const STATE_TEXT: Record<Session['state'], [Tone, string]> = {
  closed: ['ok', SVY_STATE_TEXT.closed],
  open: ['warn', SVY_STATE_TEXT.open],
  truncated: ['caution', SVY_STATE_TEXT.truncated],
  auth_failed: ['err', SVY_STATE_TEXT.auth_failed],
  malformed: ['err', SVY_STATE_TEXT.malformed],
};

/** Short label for the state chip next to the title. */
export const STATE_CHIP: Record<Session['state'], string> = {
  closed: 'complete', open: 'open', truncated: 'truncated', auth_failed: 'auth failed', malformed: 'malformed',
};

/** States worth a full-sentence notice under the header (open/closed: the chip is enough). */
export const needsNotice = (st: Session['state'], detail?: string | null): boolean =>
  !!detail || st === 'truncated' || st === 'auth_failed' || st === 'malformed';

const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

/** One dim line: created time, counts, file name. */
export function sessionMeta(s: Session, apCount: number, fileName: string): string {
  const created = s.header.createdUnix ? utcStr(s.header.createdUnix) : 'started before GPS time';
  return [created, plural(s.records.length, 'record'), `${apCount} AP${apCount === 1 ? '' : 's'}`, plural(s.chunks, 'chunk'), fileName].join(' · ');
}

export const sessionFileName = (id: number): string => `${String(id).padStart(6, '0')}.svy`;

export function sessionMapData(s: Session): MapData {
  const pts = (type: number): LatLon[] =>
    s.records.filter((r) => r.type === type && posValid(r)).map((r) => [lat(r), lon(r)] as LatLon);
  return { aps: aggregate(s.records), track: pts(REC_TRACK), marks: pts(REC_MARK) };
}

export function surveyMapData(s: Survey): MapData {
  const parts = s.parts.map((p) => sessionMapData(p.session));
  const from = seenIn(s.parts.map((p) => ({ name: p.id, records: p.session.records })));
  const aps = aggregate(surveyRecords(s)).map((ap) => ({ ...ap, sessions: from.get(ap.bssid) ?? [] }));
  return { aps, track: [], tracks: parts.map((p) => p.track), marks: parts.flatMap((p) => p.marks ?? []) };
}

export const skippedText = (s: Survey): string[] => s.skipped.map((k) => `#${k.id}: ${k.reason}`);

/** One dim line: sessions, dates, counts. */
export function surveyMeta(s: Survey, apCount: number): string {
  const dates = s.parts.map((p) => p.session.header.createdUnix).filter((t) => t > 0).map(utcDateStr);
  const [from, to] = [dates[0], dates.at(-1)];
  return [
    s.parts.map((p) => `#${p.id}`).join(', '),
    ...(from && to ? [from === to ? from : `${from} to ${to}`] : []),
    plural(s.parts.reduce((n, p) => n + p.session.records.length, 0), 'record'),
    `${apCount} AP${apCount === 1 ? '' : 's'}`,
  ].join(' · ');
}

/** What is missing from the survey or damaged in it; undefined when all is well. */
export function surveyNotice(s: Survey): { tone: Tone; text: string } | undefined {
  const damaged = s.parts.filter((p) => needsNotice(p.session.state, p.session.detail));
  const lines = [
    ...(s.skipped.length > 0 ? [`Not included: ${skippedText(s).join('; ')}`] : []),
    ...damaged.map((p) => `#${p.id}: ${STATE_TEXT[p.session.state][1]}`),
  ];
  return lines.length > 0 ? { tone: 'caution', text: lines.join('. ') } : undefined;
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
