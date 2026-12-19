// Live view: map (zoom top right) + FABs bottom right (map settings last,
// its panel opens to the left) + AP table. Below md
// the table is a drawer above the tab bar, opened by a round button at the
// bottom left (closed, only that button shows); from md a panel at the
// bottom left. Open by default only on desktop (md and a mouse); phones
// and tablets start closed. The view stays mounted under the other pages (App): while one is
// open (`active` false) only the map shows, its controls are hidden.

import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { api } from '@/core/api';
import { ApTable } from '@/features/ap-table';
import { MapSettings, SvyMap, type MapHandle } from '@/features/map';
import { useKeyGate } from '@/features/owner-key';
import { store, useStatus } from '@/store';
import { overlaps, useChrome } from '@/shared/hooks/use-chrome';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { useSwipeDown } from '@/shared/hooks/use-swipe-down';
import { errMsg } from '@/shared/lib/errors';
import { cx } from '@/shared/lib/cx';
import { media, theme } from '@/theme';
import { Button, Count, Icon, toast, toastError, useConfirm, useIconMotion } from '@/shared/ui';

import { useLiveMapData } from '../hooks/use-live-map-data';
import s from './live-view.module.css';

import { ISLAND_GAP } from './live-view.constants';
import { type FabId, type Hint } from './live-view.types';

async function act(fn: () => Promise<unknown>, ok: string): Promise<void> {
  try {
    await fn();
    toast(ok);
  } catch (e) {
    toastError(e);
  }
}

export function LiveView({ active }: { active: boolean }) {
  const status = useStatus();
  const data = useLiveMapData();
  const map = useRef<MapHandle>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // Open by default only on a desktop-sized screen with a mouse. A phone
  // (also in landscape, where it can be md wide) or a tablet starts closed,
  // so the map gets the screen.
  const [drawerOpen, setDrawerOpen] = useState(() => window.matchMedia(`${media.up('md')} and (hover: hover) and (pointer: fine)`).matches);
  // True while the drawer's height animates: the table's scrollbars are
  // hidden then, so they do not flash for the length of the transition.
  const [moving, setMoving] = useState(false);
  const [count, setCount] = useState('');
  const confirm = useConfirm();
  const gate = useKeyGate();
  const wave = useIconMotion('wave');
  const fitPop = useIconMotion('pop');
  const shake = useIconMotion('shake');

  // md and up: the panel spans the height between the window edges, and
  // only steps below the HUD / above the tab bar if it would run under one.
  const drawer = useRef<HTMLElement>(null);
  const [span, setSpan] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = drawer.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSpan((cur) => (cur && cur[0] === r.left && cur[1] === r.right ? cur : [r.left, r.right]));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const chrome = useChrome();
  const clear = (i: typeof chrome.top): string =>
    `${span && overlaps(i, span[0], span[1], ISLAND_GAP) ? i?.height ?? 0 : 0}px`;
  const panelInsets = { '--panel-top': clear(chrome.top), '--panel-bottom': clear(chrome.bottom) } as CSSProperties;

  const openDrawer = (open: boolean): void => {
    if (open === drawerOpen) return;
    setMoving(true);
    setDrawerOpen(open);
    // Fallback if no transitionend arrives (reduced motion, view hidden).
    window.setTimeout(() => setMoving(false), 1000);
  };
  // Below md the open drawer is a bottom sheet: a grab line on top instead of
  // the chevron, and a swipe down on its header closes it.
  const wide = useMediaQuery(media.up('md'));
  // Phones start closed; a window that shrinks below md closes it too, so the
  // sheet never covers the map on a phone-sized screen without a tap.
  const [wasWide, setWasWide] = useState(wide);
  if (wide !== wasWide) {
    setWasWide(wide);
    if (!wide) setDrawerOpen(false);
  }
  const swipe = useSwipeDown(() => openDrawer(false));
  const sheet = !wide && drawerOpen;

  // A scan/record command that succeeded switches its FAB at once; the
  // device's next status (about a second later) then takes over again.
  // `at`: the status it was set against; any newer status overrides it.
  const [want, setWant] = useState<{ at: typeof status; scan?: boolean; rec?: boolean }>({ at: null });
  const wanted: { scan?: boolean; rec?: boolean } = want.at === status ? want : {};
  const scanning = wanted.scan ?? status?.scan.run ?? false;
  const recording = wanted.rec ?? status?.rec.state === 'recording';

  const [hint, setHint] = useState<Hint | null>(null);
  // FAB actions report next to the button pressed, not in a toast. `minMs`:
  // the result shows no earlier than this. Resolves true on success.
  const fabAct = async (fab: FabId, fn: () => Promise<unknown>, ok: string, minMs = 0): Promise<boolean> => {
    let text = ok;
    let err = false;
    const wait = new Promise((r) => { window.setTimeout(r, minMs); });
    try {
      await fn();
    } catch (e) {
      text = errMsg(e);
      err = true;
    }
    await wait;
    setHint((h) => ({ fab, text, err, key: (h?.key ?? 0) + 1 }));
    return !err;
  };

  // Scan and record FABs. Turning on: blink for at least motion.blinkMinMs,
  // then scan glows steadily while on; record keeps blinking for the whole
  // session. Turning off: no blink, the button goes off
  // as soon as the device answers. Either way a failed command turns the
  // button red (until the next press).
  const [fabUi, setFabUi] = useState<Record<'scan' | 'rec', 'idle' | 'busy' | 'fail'>>({ scan: 'idle', rec: 'idle' });
  const switchAct = async (fab: 'scan' | 'rec', turnOn: boolean, fn: () => Promise<unknown>, ok: string): Promise<void> => {
    if (fabUi[fab] === 'busy') return;
    setFabUi((u) => ({ ...u, [fab]: turnOn ? 'busy' : 'idle' }));
    const done = await fabAct(fab, fn, ok, turnOn ? theme.motion.blinkMinMs : 0);
    if (done) setWant((w) => ({ ...(w.at === store.status ? w : {}), at: store.status, [fab]: turnOn }));
    setFabUi((u) => ({ ...u, [fab]: done ? 'idle' : 'fail' }));
  };
  const fabState = (fab: 'scan' | 'rec', on: boolean, onClass: string): string =>
    cx(fabUi[fab] === 'busy' && s.blink, fabUi[fab] === 'fail' && s.fail, fabUi[fab] === 'idle' && on && onClass);

  const hintFor = (fab: FabId) => hint?.fab === fab && (
    <span key={hint.key} className={cx(s.hint, hint.err && s.hintErr)} role="status" onAnimationEnd={() => setHint(null)}>
      {hint.text}
    </span>
  );

  const pick = (bssid: string): void => {
    setSelected(bssid);
    openDrawer(true);
  };
  const toggleRec = async (fab: HTMLElement): Promise<void> => {
    if (recording && !(await confirm({ title: 'Stop session', message: 'Stop the current session?', confirmLabel: 'Stop session' }))) return;
    // No owner key on the payload: it cannot seal a session. Ask for one in
    // a popover left of the FAB, then record. (A BLE status has no kid.)
    const noKey = status?.rec.state === 'no_key' || (status !== null && !status.partial && status.rec.kid === null);
    if (!recording && noKey && !(await gate.payload(fab, { placement: 'left-end' }))) return;
    void switchAct('rec', !recording, () => api.record(!recording), recording ? 'session stopped' : 'new session');
  };
  const clearTable = async (): Promise<void> => {
    if (!(await confirm({
      title: 'Clear AP table',
      message: 'Clear the live AP table? Sealed session files are not affected.',
      confirmLabel: 'Clear',
      tone: 'danger',
    }))) return;
    shake.play();
    void act(() => api.surveyClear(), 'table cleared');
  };

  return (
    <div className={cx(s.live, !active && s.idle)}>
      <SvyMap ref={map} data={data} selected={selected} onPick={pick} idle={!active} />
      <div className={s.fabs}>
        <div className={s.slot}>
          {hintFor('scan')}
          <button
            type="button"
            className={cx(s.fab, fabState('scan', scanning, cx(s.on, s.glow)))}
            aria-label="scan on/off"
            title={scanning ? 'Stop scan' : 'Start scan'}
            aria-busy={fabUi.scan === 'busy'}
            onClick={() => void switchAct('scan', !scanning, () => api.scan(!scanning), scanning ? 'scan off' : 'scan on')}
          >
            <Icon name={scanning ? 'radar' : 'radarOff'} />
          </button>
        </div>
        <div className={s.slot}>
          {hintFor('rec')}
          <button
            type="button"
            className={cx(s.fab, s.recFab, fabState('rec', recording, s.blink))}
            aria-label="record on/off"
            title={recording ? 'Stop recording' : 'Start recording'}
            aria-busy={fabUi.rec === 'busy'}
            onClick={(e) => void toggleRec(e.currentTarget)}
          >
            <Icon name="record" />
          </button>
        </div>
        <div className={s.slot}>
          {hintFor('mark')}
          <button type="button" className={s.fab} aria-label="mark position" title={recording ? 'Mark position' : 'Mark position (recording only)'} disabled={!recording} onClick={() => { wave.play(); void fabAct('mark', () => api.mark(), 'position marked'); }}>
            <Icon key={wave.key} name="flag" className={wave.className} />
          </button>
        </div>
        <button type="button" className={s.fab} aria-label="fit map" title="Fit map to access points" onClick={() => { fitPop.play(); map.current?.fit(); }}>
          <Icon key={fitPop.key} name="map" className={fitPop.className} />
        </button>
        <MapSettings fabClass={s.fab} openClass={s.open} />
      </div>
      {/* Below md: the closed AP table is this round button (CSS hides it from md). */}
      <button type="button" className={cx(s.fab, s.apFab, drawerOpen && s.apFabHidden)} aria-label="show AP table" title="Show AP table" onClick={() => openDrawer(true)}>
        <Icon name="list" />
      </button>
      <section
        ref={drawer}
        style={{ ...panelInsets, translate: sheet && swipe.dy ? `0 ${swipe.dy}px` : undefined }}
        className={cx(s.drawer, drawerOpen && s.drawerOpen, moving && s.moving, swipe.dragging && s.dragging)}
        onTransitionEnd={(e) => { if (e.target === e.currentTarget) setMoving(false); }}
      >
        <div className={s.drawerTop} {...(sheet ? swipe.handlers : {})}>
          <span className={s.grabber} aria-hidden="true" />
          <button type="button" className={s.handle} aria-label="show/hide AP table" title={drawerOpen ? 'Hide AP table' : 'Show AP table'} aria-expanded={drawerOpen} onClick={() => openDrawer(!drawerOpen)}>
            <Icon name="list" />
            <span>Access points</span>
          </button>
          <Count title="Access points shown / in the table">{count}</Count>
          {/* Same toggle as the title; out of the tab order (the title has it). */}
          <Button iconOnly tabIndex={-1} aria-hidden="true" className={s.chevronBtn} onClick={() => openDrawer(!drawerOpen)}>
            <Icon name="chevronDown" className={cx(s.chevron, !drawerOpen && s.chevronUp)} />
          </Button>
        </div>
        <ApTable className={s.table} rows={data.aps} selected={selected} onPick={setSelected} onZoom={(b) => map.current?.zoomTo(b)} onCount={setCount} />
        <Button iconOnly variant="danger" className={s.clear} aria-label="clear AP table" title="Clear AP table" onClick={() => void clearTable()}>
          <Icon key={shake.key} name="trash" className={shake.className} />
        </Button>
      </section>
    </div>
  );
}
