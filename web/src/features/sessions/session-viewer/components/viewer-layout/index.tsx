// Map and AP table of one session or a merged survey, under the header row.
// Below md the map fills the sheet and the AP table is a drawer over it,
// opened by a round button at the map's bottom left (as on the Live page).
// From md the table is on the left and the map on the right, split by a
// draggable separator (react-resizable-panels; the split is remembered). The
// map has the same settings FAB as the Live map, sharing its prefs.

import { useRef, useState } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';

import { ApTable } from '@/features/ap-table';
import { MapSettings, SvyMap, type MapHandle } from '@/features/map';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { useSwipeDown } from '@/shared/hooks/use-swipe-down';
import { cx } from '@/shared/lib/cx';
import { Count, Icon, MenuButton } from '@/shared/ui';
import { media } from '@/theme';

import s from '../../session-viewer.module.css';
import { Top } from '../top';
import { type LayoutProps } from './viewer-layout.types';

export function ViewerLayout({ data, follow = false, downloads, footer, ...top }: LayoutProps) {
  const [selected, setSelected] = useState<string | null>(null);
  // An AP not seen yet at the playhead is not selected (it comes back with it).
  const sel = selected !== null && data.aps.some((a) => a.bssid === selected) ? selected : null;
  const map = useRef<MapHandle>(null);
  const wide = useMediaQuery(media.up('md'));
  // Below md: the AP drawer, closed at first so the map gets the screen.
  const [listOpen, setListOpen] = useState(false);
  // Shrinking the window below md closes it too.
  const [wasWide, setWasWide] = useState(wide);
  if (wide !== wasWide) {
    setWasWide(wide);
    if (!wide) setListOpen(false);
  }
  const [count, setCount] = useState('');
  // A bottom sheet: grab line on top, swipe its header down to close.
  const swipe = useSwipeDown(() => setListOpen(false));
  // As on the Live page, picking an AP on the map opens the drawer at its row.
  const pick = (bssid: string): void => {
    setSelected(bssid);
    if (!wide) setListOpen(true);
  };
  const split = useDefaultLayout({ id: 'svy-session-split', storage: localStorage });

  // Settings FAB over the map's bottom-right corner, outside the map's clip so
  // the panel can spill over the table; the same prefs as the Live map.
  const mapView = (
    <div className={s.mapBox}>
      <SvyMap ref={map} variant="panel" data={data} selected={sel} onPick={pick} follow={follow} />
      <MapSettings className={s.mapSettings} />
      {!wide && (
        <button type="button" className={cx(s.apFab, listOpen && s.apFabHidden)} aria-label="show AP table"
          title="Show AP table" onClick={() => setListOpen(true)}>
          <Icon name="list" />
        </button>
      )}
    </div>
  );
  const mapCol = (
    <div className={s.mapCol}>
      {mapView}
      {footer}
    </div>
  );
  const table = (
    <ApTable bounded className={s.table} rows={data.aps} selected={sel} onPick={setSelected}
      onZoom={(b) => map.current?.zoomTo(b)} throttleMs={0} />
  );

  return (
    <div className={s.viewer}>
      <Top
        {...top}
        actions={(
          <MenuButton look={{ size: 'small' }} aria-label="download" className={s.download} align="end"
            label={<><Icon name="download" /><span className={s.downloadText}>Download</span></>} items={downloads} />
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
        <div className={s.body}>
          {mapCol}
          <section className={cx(s.drawer, listOpen && s.drawerOpen, swipe.dragging && s.dragging)} aria-label="access points"
            style={swipe.dy ? { translate: `0 ${swipe.dy}px` } : undefined}>
            <div className={s.drawerTop} {...(listOpen ? swipe.handlers : {})}>
              <span className={s.grabber} aria-hidden="true" />
              <button type="button" className={s.handle} aria-expanded={listOpen} title="Hide AP table"
                onClick={() => setListOpen(false)}>
                <Icon name="list" />
                <span>Access points</span>
              </button>
              <Count title="Access points shown / in the table">{count}</Count>
            </div>
            <ApTable className={s.drawerTable} rows={data.aps} selected={sel} onPick={setSelected}
              onZoom={(b) => map.current?.zoomTo(b)} throttleMs={0} onCount={setCount} />
          </section>
        </div>
      )}
    </div>
  );
}
