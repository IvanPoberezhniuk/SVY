// Full-screen sheet over the sessions list: a decrypted session (with
// playback) or several merged into one survey, on a map and in the AP table,
// with exports and a report. The layout is components/viewer-layout.

import { useMemo, type ReactNode } from 'react';

import type { Session } from '@/core/crypto/session';
import { fileStamp } from '@/core/format';
import { surveyRecords, type Survey } from '@/core/survey/merge';
import { buildTimeline, countAt, inGap, posAt, PrefixAggregator, splitTrack } from '@/core/survey/timeline';
import { type MapData } from '@/features/map';
import { PlaybackBar, usePlaybackClock, useThrottledClockState } from '@/features/playback';

import {
  needsNotice, sessionMapData, sessionMeta, skippedText, STATE_CHIP, STATE_TEXT, surveyMapData, surveyMeta, surveyNotice,
} from '../session-model';
import s from './session-viewer.module.css';

import { Top } from './components/top';
import { ViewerLayout } from './components/viewer-layout';
import { PLAYBACK_UPDATE_MS } from './session-viewer.constants';
import { downloadItems } from './session-viewer.helpers';

/** The viewer before the session is decrypted: same header, `children` fill the body. */
export function SessionPending({ title, onBack, meta, children }: { title: string; onBack: () => void; meta: ReactNode; children?: ReactNode }) {
  return (
    <div className={s.viewer}>
      <Top title={title} onBack={onBack} meta={meta} />
      {children}
    </div>
  );
}

export function SessionViewer({ title, session, active, onBack }: { title: string; session: Session; active: boolean; onBack: () => void }) {
  const whole = useMemo(() => sessionMapData(session), [session]);
  // Playback: the map and table show the session as of the playhead. At the
  // end and stopped (where it starts) they show all of it, as before.
  const tl = useMemo(() => buildTimeline(session.records), [session]);
  const prefix = useMemo(() => new PrefixAggregator(tl.recs), [tl]);
  const clock = usePlaybackClock(tl);
  const pb = useThrottledClockState(clock, PLAYBACK_UPDATE_MS);
  const playing = pb.playing || pb.t < tl.duration;
  const data = useMemo<MapData>(() => {
    if (!playing) return whole;
    const { flown, ahead } = splitTrack(tl, pb.t);
    const here = posAt(tl, pb.t);
    return {
      aps: prefix.at(countAt(tl, pb.t)), track: flown, trackAhead: ahead, marks: whole.marks,
      here: here && { pos: here, stale: inGap(tl, pb.t) },
    };
  }, [playing, whole, tl, prefix, pb.t]);
  const [tone, text] = STATE_TEXT[session.state];
  const full = text + (session.detail ? ` (${session.detail})` : '');
  const id = session.header.sessionId;

  return (
    <ViewerLayout
      title={`Session #${id}`}
      onBack={onBack}
      chip={{ tone, label: STATE_CHIP[session.state], full }}
      meta={sessionMeta(session, whole.aps.length, title)}
      notice={needsNotice(session.state, session.detail) ? { tone, text: full } : undefined}
      data={data}
      follow={playing && pb.follow}
      downloads={downloadItems({
        base: title.replace(/\.svy$/, ''), records: () => session.records,
        report: { title: `Wi-Fi survey, session #${id}`, parts: [{ name: `#${id}`, session }], skipped: [] },
      })}
      footer={<PlaybackBar tl={tl} clock={clock} active={active} />}
    />
  );
}

/** Several sessions as one survey: all routes and APs at once, no playback
 *  (the sessions have no common time axis). */
export function SurveyViewer({ survey, onBack }: { survey: Survey; onBack: () => void }) {
  const data = useMemo(() => surveyMapData(survey), [survey]);
  const named = survey.parts.map((p) => ({ name: `#${p.id}`, session: p.session }));
  return (
    <ViewerLayout
      title={`Survey of ${survey.parts.length} session${survey.parts.length === 1 ? '' : 's'}`}
      onBack={onBack}
      meta={surveyMeta(survey, data.aps.length)}
      notice={surveyNotice(survey)}
      data={data}
      downloads={downloadItems({
        base: `svy-survey-${fileStamp()}`, records: () => surveyRecords(survey),
        parts: named.map((p) => ({ name: p.name, records: p.session.records })),
        report: { title: `Wi-Fi survey, ${survey.parts.map((p) => `#${p.id}`).join(', ')}`, parts: named, skipped: skippedText(survey) },
      })}
    />
  );
}
