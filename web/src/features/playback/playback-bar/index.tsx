// Session playback bar, after YouTube's: a scrub track (played part in the
// accent, mark ticks as chapters, no-fix stretches hatched, an activity graph
// of new APs on hover, a time preview at the pointer) over a row of
// controls. Keyboard (YouTube keys, react-hotkeys-hook, physical keys so any
// layout works): Space/K play, ←/→ 5 s, J/L 10 s, ,/. one record, Home/End,
// 0-9 to 0-90 %, Shift+,/. speed, F follow.

import { useHotkeys } from 'react-hotkeys-hook';

import { elapsedStr } from '@/core/format';
import { clockAt, seenAt, stepRecord, type Timeline } from '@/core/survey/timeline';
import { Button, Count, Icon, MenuButton, useIconMotion } from '@/shared/ui';

import { SPEEDS, type PlaybackClock } from '../clock';
import { useClockState } from '../hooks/use-playback';
import s from './playback-bar.module.css';

import { onButton, ownedElsewhere, speedLabel } from './playback-bar.helpers';
import { JUMP_MS, SEEK_MS } from './playback-bar.constants';
import { Scrubber } from './components/scrubber';

export function PlaybackBar({ tl, clock, active }: { tl: Timeline; clock: PlaybackClock; active: boolean }) {
  const st = useClockState(clock);
  const back = useIconMotion('nudgeLeft');
  const fwd = useIconMotion('nudgeRight');
  const skip = (ms: number): void => {
    (ms < 0 ? back : fwd).play();
    clock.skip(ms);
  };
  const enabled = active && tl.duration > 0;
  const opts = { enabled, ignoreEventWhen: ownedElsewhere, preventDefault: true };

  useHotkeys('space, k', () => clock.toggle(), { ...opts, ignoreEventWhen: onButton }, [clock]);
  useHotkeys('left', () => clock.skip(-SEEK_MS), opts, [clock]);
  useHotkeys('right', () => clock.skip(SEEK_MS), opts, [clock]);
  useHotkeys('j', () => skip(-JUMP_MS), opts, [clock]);
  useHotkeys('l', () => skip(JUMP_MS), opts, [clock]);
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
        <Button iconOnly size="small" disabled={!enabled} onClick={() => skip(-JUMP_MS)} aria-label="back 10 seconds" title="Back 10 s (j)">
          <Icon key={back.key} name="skipBack" className={back.className} />
        </Button>
        <Button iconOnly size="small" disabled={!enabled} onClick={() => skip(JUMP_MS)} aria-label="forward 10 seconds" title="Forward 10 s (l)">
          <Icon key={fwd.key} name="skipForward" className={fwd.className} />
        </Button>
        <span className={s.time}>
          {clockStr && <span className={s.utc}>{clockStr}</span>}
          {`${elapsedStr(st.t)} / ${elapsedStr(tl.duration)}`}
        </span>
        <Count className={s.count} title="Access points seen so far / in the session">{`${seenAt(tl, st.t)} / ${total}`}</Count>
        <span className={s.spacer} />
        <Button iconOnly size="small" disabled={!enabled} aria-pressed={st.follow}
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
