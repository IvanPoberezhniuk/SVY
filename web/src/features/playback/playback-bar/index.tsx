// Session playback bar, after YouTube's: a scrub track (played part in the
// accent, mark ticks as chapters, no-fix stretches hatched, an activity graph
// of new APs on hover, a time preview at the pointer) over a row of
// controls. Keyboard (YouTube keys, react-hotkeys-hook, physical keys so any
// layout works): Space/K play, ←/→ 5 s, J/L 10 s, ,/. one record, Home/End,
// 0-9 to 0-90 %, Shift+,/. speed, F follow.

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

import { clockAt, elapsedStr, inGap, seenAt, stepRecord, type Timeline } from '@/core/survey/timeline';
import { cx } from '@/shared/lib/cx';
import { Button, Icon, MenuButton } from '@/shared/ui';

import { SPEEDS, type PlaybackClock } from '../clock';
import { useClockState } from '../hooks/use-playback';
import s from './playback-bar.module.css';

const SEEK_MS = 5_000;
const JUMP_MS = 10_000;

/** Keys go to whatever owns them: a field, a menu or dialog, the map (arrows pan it). */
function ownedElsewhere(e: KeyboardEvent): boolean {
  const el = e.target instanceof Element ? e.target : null;
  return el?.closest('[role="menu"], [role="dialog"], dialog, .maplibregl-map') != null;
}

/** Space on a focused button presses that button, as on YouTube. */
const onButton = (e: KeyboardEvent): boolean =>
  ownedElsewhere(e) || (e.target instanceof Element && e.target.closest('button, a, [role="button"], [role="menuitem"]') != null);

const speedLabel = (v: number): string => `${v}×`;

export function PlaybackBar({ tl, clock, active }: { tl: Timeline; clock: PlaybackClock; active: boolean }) {
  const st = useClockState(clock);
  const enabled = active && tl.duration > 0;
  const opts = { enabled, ignoreEventWhen: ownedElsewhere, preventDefault: true };

  useHotkeys('space, k', () => clock.toggle(), { ...opts, ignoreEventWhen: onButton }, [clock]);
  useHotkeys('left', () => clock.skip(-SEEK_MS), opts, [clock]);
  useHotkeys('right', () => clock.skip(SEEK_MS), opts, [clock]);
  useHotkeys('j', () => clock.skip(-JUMP_MS), opts, [clock]);
  useHotkeys('l', () => clock.skip(JUMP_MS), opts, [clock]);
  useHotkeys('comma, period', (e) => {
    clock.pause();
    clock.seek(stepRecord(tl, clock.get().t, e.code === 'Comma' ? -1 : 1));
  }, opts, [clock, tl]);
  useHotkeys('home, end', (e) => clock.seek(e.code === 'Home' ? 0 : tl.duration), opts, [clock, tl]);
  useHotkeys('0, 1, 2, 3, 4, 5, 6, 7, 8, 9', (e) => {
    const d = Number(e.code.replace(/\D/g, ''));
    clock.seek((tl.duration * d) / 10);
  }, opts, [clock, tl]);
  useHotkeys('shift+comma, shift+period', (e) => clock.stepSpeed(e.code === 'Comma' ? -1 : 1), opts, [clock]);
  useHotkeys('f', () => clock.setFollow(!clock.get().follow), opts, [clock]);

  const clockStr = clockAt(tl, st.t);
  const total = tl.seen[tl.seen.length - 1] ?? 0;
  return (
    <div className={s.bar}>
      <Scrubber tl={tl} clock={clock} t={st.t} />
      <div className={s.controls}>
        <Button iconOnly size="small" disabled={!enabled} onClick={() => clock.toggle()}
          aria-label={st.playing ? 'pause' : 'play'} title={st.playing ? 'Pause (k)' : 'Play (k)'}>
          <Icon name={st.playing ? 'pause' : 'play'} />
        </Button>
        <Button iconOnly size="small" disabled={!enabled} onClick={() => clock.skip(-JUMP_MS)} aria-label="back 10 seconds" title="Back 10 s (j)">
          <Icon name="skipBack" />
        </Button>
        <Button iconOnly size="small" disabled={!enabled} onClick={() => clock.skip(JUMP_MS)} aria-label="forward 10 seconds" title="Forward 10 s (l)">
          <Icon name="skipForward" />
        </Button>
        <span className={s.time}>
          {clockStr && <span className={s.utc}>{clockStr}</span>}
          {`${elapsedStr(st.t)} / ${elapsedStr(tl.duration)}`}
        </span>
        <span className={s.count}>{`${seenAt(tl, st.t)} / ${total} APs`}</span>
        <span className={s.spacer} />
        <Button iconOnly size="small" disabled={!enabled} aria-pressed={st.follow} className={cx(st.follow && s.on)}
          onClick={() => clock.setFollow(!st.follow)} aria-label="follow the drone" title="Follow the drone (f)">
          <Icon name="crosshair" />
        </Button>
        <MenuButton look={{ size: 'small' }} disabled={!enabled} aria-label={`speed ${speedLabel(st.speed)}`}
          label={speedLabel(st.speed)}
          items={SPEEDS.map((v) => ({ key: String(v), label: speedLabel(v), checked: v === st.speed, onSelect: () => clock.setSpeed(v) }))} />
      </div>
    </div>
  );
}

/** The track: click to jump, drag to scrub (playing pauses meanwhile and resumes). */
function Scrubber({ tl, clock, t }: { tl: Timeline; clock: PlaybackClock; t: number }) {
  const el = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ resume: boolean } | null>(null);
  const D = tl.duration;
  const pct = (ms: number): string => `${D > 0 ? (ms / D) * 100 : 100}%`;

  const timeAt = (clientX: number): number => {
    const r = el.current?.getBoundingClientRect();
    if (!r || r.width === 0) return 0;
    return Math.min(D, Math.max(0, ((clientX - r.left) / r.width) * D));
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (D <= 0 || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const resume = clock.get().playing;
    clock.pause();
    setDrag({ resume });
    clock.seek(timeAt(e.clientX));
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const at = timeAt(e.clientX);
    setHover(at);
    if (drag) clock.seek(at);
  };
  const up = (): void => {
    if (drag?.resume) clock.play();
    setDrag(null);
  };

  const max = Math.max(1, ...tl.activity);
  const graph = `M0,24 ${tl.activity.map((v, i) => `L${i + 0.5},${24 - (v / max) * 22}`).join(' ')} L${tl.activity.length},24 Z`;
  const preview = hover ?? (drag ? t : null);
  const valueText = `${elapsedStr(t)} of ${elapsedStr(D)}, ${seenAt(tl, t)} APs`;

  return (
    <div
      ref={el}
      className={cx(s.scrub, drag && s.dragging, D <= 0 && s.disabled)}
      role="slider"
      tabIndex={D > 0 ? 0 : -1}
      aria-label="playback position"
      aria-valuemin={0}
      aria-valuemax={Math.round(D / 1000)}
      aria-valuenow={Math.round(t / 1000)}
      aria-valuetext={valueText}
      aria-disabled={D <= 0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={() => setHover(null)}
    >
      <svg className={s.graph} viewBox={`0 0 ${tl.activity.length} 24`} preserveAspectRatio="none" aria-hidden>
        <path d={graph} />
      </svg>
      <div className={s.rail} aria-hidden>
        {tl.gaps.map(([a, b]) => (
          <span key={a} className={s.gap} style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
        ))}
        <span className={s.played} style={{ width: pct(t) }} />
        {hover !== null && hover > t && <span className={s.hovered} style={{ left: pct(t), width: `calc(${pct(hover)} - ${pct(t)})` }} />}
        {tl.marks.map((m) => <span key={m} className={s.mark} style={{ left: pct(m) }} />)}
        <span className={s.thumb} style={{ left: pct(t) }} />
      </div>
      {preview !== null && (
        <span className={s.tip} style={{ left: `clamp(56px, ${pct(preview)}, calc(100% - 56px))` }} aria-hidden>
          <strong>{clockAt(tl, preview) ?? elapsedStr(preview)}</strong>
          <span>{`${clockAt(tl, preview) ? `${elapsedStr(preview)} · ` : ''}${seenAt(tl, preview)} APs${inGap(tl, preview) ? ' · no fix' : ''}`}</span>
        </span>
      )}
    </div>
  );
}
