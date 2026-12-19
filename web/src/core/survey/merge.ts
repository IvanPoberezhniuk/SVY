// Several decrypted sessions as one survey. Pure: no DOM. Sessions of one payload have rising ids, so
// id order is time order; first/last seen and "latest channel" depend on it.

import { SVY_STATE_TEXT } from './state-text';
import { openSession, type Session } from '../crypto/session';
import type { SvyRecord } from '../crypto/record';

export interface SurveyPart { id: number; session: Session }
export interface SurveySkip { id: number; reason: string }
export interface Survey {
  /** Ascending id; never empty. */
  parts: SurveyPart[];
  /** Sessions picked but not in the survey, with why. */
  skipped: SurveySkip[];
}

/** Decrypts one file. Damaged files keep their verified records, as in the
 *  single-session viewer; one with none left (or the wrong key) is a skip. */
export function openPart(id: number, data: Uint8Array, priv: Uint8Array): SurveyPart | SurveySkip {
  let session: Session;
  try {
    session = openSession(data, priv);
  } catch (e) {
    return { id, reason: e instanceof Error ? e.message : String(e) };
  }
  if (session.records.length === 0) {
    const damaged = session.state !== 'closed' && session.state !== 'open';
    return { id, reason: damaged ? SVY_STATE_TEXT[session.state] : 'no records' };
  }
  return { id, session };
}

export function buildSurvey(results: readonly (SurveyPart | SurveySkip)[]): Survey {
  const byId = [...results].sort((a, b) => a.id - b.id);
  return {
    parts: byId.filter((r): r is SurveyPart => 'session' in r),
    skipped: byId.filter((r): r is SurveySkip => 'reason' in r),
  };
}

export const surveyRecords = (s: Survey): SvyRecord[] => s.parts.flatMap((p) => p.session.records);
