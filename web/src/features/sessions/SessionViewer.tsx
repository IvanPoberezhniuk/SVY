// Full-screen sheet over the sessions list: decrypted session on a map and
// in the AP table, with exports. Map above table below md; from md the
// table is on the left and the map on the right, split by a draggable
// separator (react-resizable-panels; the split is remembered). The map has
// the same settings FAB as the Live map, sharing its prefs.

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';

import type { Session } from '@/core/crypto/session';
import { EXPORTERS, type ExportFormat } from '@/core/survey/export';
import { ApTable } from '@/features/ap-table';
import { MapSettings, SvyMap, type MapHandle } from '@/features/map';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { download } from '@/shared/lib/download';
import { cx } from '@/shared/lib/cx';
import { Button, Icon, MenuButton, Text, toneClass, type Tone } from '@/shared/ui';
import { media } from '@/theme';

import { needsNotice, sessionMapData, sessionMeta, STATE_CHIP, STATE_TEXT } from './sessionModel';
import s from './SessionViewer.module.css';

/** Download menu: format, what it holds. */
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
      <Button iconOnly aria-label="back to sessions" title="back to sessions" onClick={onBack}><Icon name="arrowLeft" /></Button>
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

/** #sessions/N with nothing decrypted yet (reload, pasted link): why, and
 *  an action (Open) when there is one. */
/** The viewer before the session is decrypted: same header, `children` fill the body. */
export function SessionPending({ title, onBack, meta, children }: { title: string; onBack: () => void; meta: ReactNode; children?: ReactNode }) {
  return (
    <div className={s.viewer}>
      <Top title={title} onBack={onBack} meta={meta} />
      {children}
    </div>
  );
}

export function SessionViewer({ title, session, onBack }: { title: string; session: Session; onBack: () => void }) {
  const data = useMemo(() => sessionMapData(session), [session]);
  const [selected, setSelected] = useState<string | null>(null);
  const map = useRef<MapHandle>(null);
  const wide = useMediaQuery(media.up('md'));
  const split = useDefaultLayout({ id: 'svy-session-split', storage: localStorage });
  const [tone, text] = STATE_TEXT[session.state];
  const full = text + (session.detail ? ` (${session.detail})` : '');

  const exp = (f: ExportFormat): void => {
    const e = EXPORTERS[f];
    download(title.replace('.svy', `.${e.ext}`), e.fn(session.records), e.mime);
  };

  // Settings FAB over the map's top-left corner, outside the map's clip so
  // the panel can spill over the table; the same prefs as the Live map.
  const mapView = (
    <div className={s.mapBox}>
      <SvyMap ref={map} variant="panel" data={data} selected={selected} onPick={setSelected} />
      <MapSettings placement="right-down" className={s.mapSettings} />
    </div>
  );
  const table = (
    <ApTable bounded className={s.table} rows={data.aps} selected={selected} onPick={setSelected}
      onZoom={(b) => map.current?.zoomTo(b)} throttleMs={0} />
  );

  return (
    <div className={s.viewer}>
      <Top
        title={`Session #${session.header.sessionId}`}
        onBack={onBack}
        chip={{ tone, label: STATE_CHIP[session.state], full }}
        meta={sessionMeta(session, data.aps.length, title)}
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
          <Panel id="map" minSize="25" className={s.pane}>{mapView}</Panel>
        </Group>
      ) : (
        <div className={s.body}>{mapView}{table}</div>
      )}
    </div>
  );
}
