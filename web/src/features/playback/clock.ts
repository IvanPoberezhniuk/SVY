// Playback clock for a session: the playhead (ms on the timeline), play /
// pause and speed. An external store, so the bar can follow it every frame
// while the map and table follow it throttled (usePlayback). Advances on
// requestAnimationFrame while playing and stops at the end.

export const SPEEDS = [0.5, 1, 2, 4, 8, 16] as const;
export const DEFAULT_SPEED = 4;

export interface ClockState {
  t: number;
  playing: boolean;
  speed: number;
  follow: boolean;
}

export class PlaybackClock {
  private state: ClockState;
  private readonly listeners = new Set<() => void>();
  private raf = 0;
  private last = 0;

  /** Starts at the end: the whole session, as before there was playback. */
  constructor(readonly duration: number) {
    this.state = { t: duration, playing: false, speed: DEFAULT_SPEED, follow: false };
  }

  get = (): ClockState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(patch: Partial<ClockState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  private clamp = (t: number): number => Math.min(this.duration, Math.max(0, t));

  play(): void {
    if (this.duration <= 0 || this.state.playing) return;
    // At the end, Play starts over (as YouTube does).
    this.set({ playing: true, t: this.state.t >= this.duration ? 0 : this.state.t });
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void {
    cancelAnimationFrame(this.raf);
    if (this.state.playing) this.set({ playing: false });
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(t: number): void {
    this.set({ t: this.clamp(t) });
  }

  skip(deltaMs: number): void {
    this.seek(this.state.t + deltaMs);
  }

  setSpeed(speed: number): void {
    this.set({ speed });
  }

  /** One step along SPEEDS (Shift+, / Shift+.). */
  stepSpeed(dir: -1 | 1): void {
    const i = SPEEDS.findIndex((v) => v >= this.state.speed);
    const next = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, (i < 0 ? SPEEDS.length - 1 : i) + dir))]!;
    this.setSpeed(next);
  }

  setFollow(follow: boolean): void {
    this.set({ follow });
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.listeners.clear();
  }

  private tick = (now: number): void => {
    // A hidden tab gets no frames; cap the step so it does not jump on return.
    const dt = Math.min(now - this.last, 250);
    this.last = now;
    const t = this.state.t + dt * this.state.speed;
    if (t >= this.duration) {
      this.set({ t: this.duration, playing: false });
      return;
    }
    this.set({ t });
    this.raf = requestAnimationFrame(this.tick);
  };
}
