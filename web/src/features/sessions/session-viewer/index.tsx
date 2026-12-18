// Full-screen sheet over the sessions list: decrypted session on a map and
// in the AP table, with exports. Map above table below md; from md the
// table is on the left and the map on the right, split by a draggable
// separator (react-resizable-panels; the split is remembered). The map has
// the same settings FAB as the Live map, sharing its prefs.

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';

import type { Session } from '@/core/crypto/session';
import { EXPORTERS, type ExportFormat } from '@/core/survey/export';
import { buildTimeline, countAt, inGap, posAt, PrefixAggregator, splitTrack } from '@/core/survey/timeline';
import { ApTable } from '@/features/ap-table';
import { MapSettings, SvyMap, type MapData, type MapHandle } from '@/features/map';
import { PlaybackBar, usePlaybackClock, useThrottledClockState } from '@/features/playback';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { download } from '@/shared/lib/download';
import { cx } from '@/shared/lib/cx';
import { Button, Icon, MenuButton, Text, toneClass, type Tone } from '@/shared/ui';
import { media } from '@/theme';

import { needsNotice, sessionMapData, sessionMeta, STATE_CHIP, STATE_TEXT } from '../session-model';
import s from './session-viewer.module.css';

/** Download menu: format, what it holds. */
/** How often the map and table follow the playhead, ms (the bar follows every frame). */
const PLAYBACK_UPDATE_MS = 66;

const EXPORTS: [ExportFormat, string, string][] = [
  ['csv', 'CSV', 'every record, one row each'],
  ['geojson', 'GeoJSON', 'APs as points + track, for GIS'],
  ['kml', 'KML', 'APs + track, for Google Earth'],
  ['wigle', 'WiGLE CSV', 'for upload to wigle.net'],
];

interface TopProps {
  title: string;
  onBack: () => void;
  /** State chip after the title: tone, short label, full sentence (tooltip). */
  chip?: { tone: Tone; label: string; full: string };
  /** The dim line under the title. */
  meta: ReactNode;
  /** Right end of the row (Download). */
  actions?: ReactNode;
  /** A toned line under the meta, for states that need the full sentence. */
  notice?: { tone: Tone; text: string };
}

/** Header row: back | title + chip / meta (/ notice) | actions. Shared by the
 *  viewer and its pending state. */
function Top({ title, onBack, chip, meta, actions, notice }: TopProps) {
  return (
    <header className={s.top}>
      <Button iconOnly aria-label="back to sessions" title="Back to sessions" onClick={onBack}><Icon name="arrowLeft" /></Button>
      <div className={s.heading}>
        <div className={s.titleRow}>
          <h2 className={s.title}>{title}</h2>
          {chip && <span className={cx(s.chip, toneClass(chip.tone))} title={chip.full}>{chip.label}</span>}
        </div>
        <div className={s.meta}>{meta}</div>
        {notice && <Text tone={notice.tone} className={s.notice}>{notice.text}</Text>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
    </header>
  );
}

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
  const [selected, setSelected] = useState<string | null>(null);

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
  // An AP not seen yet at the playhead is not selected (it comes back with it).
  const sel = selected !== null && data.aps.some((a) => a.bssid === selected) ? selected : null;
  const map = useRef<MapHandle>(null);
  const wide = useMediaQuery(media.up('md'));
  const split = useDefaultLayout({ id: 'svy-session-split', storage: localStorage });
  const [tone, text] = STATE_TEXT[session.state];
  const full = text + (session.detail ? ` (${session.detail})` : '');

  const exp = (f: ExportFormat): void => {
    const e = EXPORTERS[f];
    download(title.replace('.svy', `.${e.ext}`), e.fn(session.records), e.mime);
  };

  // Settings FAB over the map's bottom-right corner, outside the map's clip so
  // the panel can spill over the table; the same prefs as the Live map.
  const mapView = (
    <div className={s.mapBox}>
      <SvyMap ref={map} variant="panel" data={data} selected={sel} onPick={setSelected} follow={playing && pb.follow} />
      <MapSettings className={s.mapSettings} />
    </div>
  );
  const mapCol = (
    <div className={s.mapCol}>
      {mapView}
      <PlaybackBar tl={tl} clock={clock} active={active} />
    </div>
  );
  const table = (
    <ApTable bounded className={s.table} rows={data.aps} selected={sel} onPick={setSelected}
      onZoom={(b) => map.current?.zoomTo(b)} throttleMs={0} />
  );

  return (
    <div className={s.viewer}>
      <Top
        title={`Session #${session.header.sessionId}`}
        onBack={onBack}
        chip={{ tone, label: STATE_CHIP[session.state], full }}
        meta={sessionMeta(session, whole.aps.length, title)}
        notice={needsNotice(session.state, session.detail) ? { tone, text: full } : undefined}
        actions={(
          <MenuButton look={{ size: 'small' }} aria-label="download" className={s.download}
            label={<><Icon name="download" /><span className={s.downloadText}>Download</span></>}
            items={EXPORTS.map(([f, label, hint]) => ({ key: f, label, hint, onSelect: () => exp(f) }))} />
        )}
      />
      {wide ? (
        <Group orientation="horizontal" className={s.split}
          defaultLayout={split.defaultLayout} onLayoutChanged={split.onLayoutChanged}>
          <Panel id="aps" defaultSize="40" minSize="20" className={s.pane}>{table}</Panel>
          <Separator className={s.separator} />
          <Panel id="map" minSize="25" className={s.pane}>{mapCol}</Panel>
        </Group>
      ) : (
        <div className={s.body}>{mapCol}{table}</div>
      )}
    </div>
  );
}
