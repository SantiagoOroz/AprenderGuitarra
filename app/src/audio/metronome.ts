/**
 * Metronome with Web Audio clicks (short sine bursts with a gain envelope).
 *
 * Two modes:
 * - Free mode (`start()` / `stop()`): clicks at `bpm`, with optional count-in bars.
 * - Follow mode (`follow()`): clicks on a beat grid of the song, locked to the song position
 *   reported by `position()`. Stop with `unfollow()`.
 *
 * Scheduling uses a look-ahead: a timer every 25 ms schedules clicks up to 120 ms ahead on the
 * AudioContext clock, so timer jitter does not affect timing.
 *
 * Clock note for follow mode: `position().ctxTime` must be on THIS metronome's AudioContext
 * clock. If the position source uses another AudioContext (e.g. the stem player), the caller
 * converts its time with ctxToPerfMs / perfMsToCtx (src/core/clock.ts) before returning it.
 */
import { Emitter } from './emitter';
import { median } from '../dsp/stats';

export type Accent = 'strong' | 'normal' | 'off';
export type Subdivision = 1 | 2 | 3 | 4;

/** Emitted for every beat (including count-in beats, which have negative beatIndex). */
export interface BeatEvent {
  /** 0 = first beat after the count-in. Count-in beats are negative. */
  beatIndex: number;
  /** Position in the bar, 0-based (accounts for count-in). */
  barBeat: number;
  /** AudioContext time (s) of the click. */
  ctxTime: number;
}

export interface GridBeat {
  /** Song ms at 100 % speed. */
  timeMs: number;
  downbeat: boolean;
}

export interface FollowPosition {
  /** Song position in ms at the moment it was sampled. */
  songMs: number;
  /** AudioContext time (s) of the metronome context at which songMs was sampled. */
  ctxTime: number;
  /** Song ms per real ms (1 = 100 % speed). */
  rate: number;
  playing: boolean;
}

type ClickKind = 'strong' | 'normal' | 'sub';

const LOOKAHEAD_S = 0.12;
const TIMER_MS = 25;
const CLICK_DURATION_S = 0.05;
const CLICK_ATTACK_S = 0.002;
const CLICK_FREQ_HZ: Record<ClickKind, number> = { strong: 1600, normal: 1000, sub: 750 };
const CLICK_LEVEL: Record<ClickKind, number> = { strong: 1, normal: 0.6, sub: 0.35 };
/** Position jumps larger than this (ms) are treated as seeks or loops. */
const SEEK_BACK_MS = 150;
const SEEK_FWD_MS = 300;
const TAP_RESET_MS = 2000;
const TAP_HISTORY = 5; // 4 intervals

interface PendingClick {
  osc: OscillatorNode;
  gain: GainNode;
  time: number;
}

interface FollowClick {
  songMs: number;
  kind: ClickKind;
  beatIndex: number;
  barBeat: number;
  isBeat: boolean;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Metronome {
  /** Emitted for UI flashing, aligned to the click time via setTimeout. */
  readonly beat = new Emitter<BeatEvent>();

  private readonly out: GainNode;
  private _bpm = 100;
  private _beatsPerBar = 4;
  private _subdivision: Subdivision = 1;
  private _accents: Accent[] = ['strong'];
  private _volume = 0.8;
  private _countIn = 0;

  private _running = false;
  private nextStepTime = 0;
  private stepIndex = 0;

  private followActive = false;
  private followClicks: FollowClick[] = [];
  private followPos: (() => FollowPosition | null) | null = null;
  private followPtr = 0;
  private lastFollow: FollowPosition | null = null;

  private timer: ReturnType<typeof setInterval> | null = null;
  private pending: PendingClick[] = [];
  private taps: number[] = [];

  constructor(private readonly ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
  }

  /** Beats per minute (20..300). */
  get bpm(): number {
    return this._bpm;
  }

  set bpm(value: number) {
    this._bpm = clamp(value, 20, 300);
  }

  /** Beats per bar (1..12). Accents are by position in the bar. */
  get beatsPerBar(): number {
    return this._beatsPerBar;
  }

  set beatsPerBar(value: number) {
    this._beatsPerBar = clamp(Math.round(value), 1, 12);
  }

  /** Clicks per beat (1 = none, 2 = eighths, 3 = triplets, 4 = sixteenths). */
  get subdivision(): Subdivision {
    return this._subdivision;
  }

  set subdivision(value: Subdivision) {
    this._subdivision = clamp(Math.round(value), 1, 4) as Subdivision;
  }

  /** Accent per beat of the bar. Missing entries count as 'normal'. Affects free mode. */
  get accents(): Accent[] {
    return [...this._accents];
  }

  set accents(value: Accent[]) {
    this._accents = [...value];
  }

  /** Click volume 0..1. */
  get volume(): number {
    return this._volume;
  }

  set volume(value: number) {
    this._volume = clamp(value, 0, 1);
  }

  /** Count-in bars before beat 0 (0..2). Free mode only. */
  get countIn(): number {
    return this._countIn;
  }

  set countIn(value: number) {
    this._countIn = clamp(Math.round(value), 0, 2);
  }

  /** True while free mode is running. */
  get running(): boolean {
    return this._running;
  }

  /** True while follow mode is active. */
  get following(): boolean {
    return this.followActive;
  }

  /** Starts free mode. Stops follow mode if it was active. */
  start(): void {
    if (this._running) return;
    this.unfollow();
    void this.ctx.resume();
    this._running = true;
    this.stepIndex = 0;
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.ensureTimer();
  }

  /** Stops free mode. Clicks already scheduled in the future are cancelled. */
  stop(): void {
    if (!this._running) return;
    this._running = false;
    this.cancelFuture(this.ctx.currentTime);
    this.maybeStopTimer();
  }

  /**
   * Follow mode: clicks on `grid` (song ms at 100 % speed), locked to `position()`.
   * Downbeats use the strong click; `subdivision` > 1 adds evenly spaced clicks between
   * consecutive grid beats. A grid beat whose accent for its bar position is 'off' is skipped.
   * Seeks and loops (backward jumps, or forward jumps > 300 ms) reset the scheduled clicks.
   * Stops free mode if it was running.
   */
  follow(grid: GridBeat[], position: () => FollowPosition | null): void {
    this.stop();
    const sorted = [...grid].sort((a, b) => a.timeMs - b.timeMs);
    const sub = this._subdivision;
    const bpb = this._beatsPerBar;
    const clicks: FollowClick[] = [];
    let barBeat = -1;
    for (let i = 0; i < sorted.length; i++) {
      const g = sorted[i];
      barBeat = g.downbeat || barBeat < 0 ? 0 : (barBeat + 1) % bpb;
      if (this.accentAt(barBeat) !== 'off') {
        clicks.push({
          songMs: g.timeMs,
          kind: g.downbeat ? 'strong' : 'normal',
          beatIndex: i,
          barBeat,
          isBeat: true,
        });
      }
      if (sub > 1 && i + 1 < sorted.length) {
        const next = sorted[i + 1].timeMs;
        for (let k = 1; k < sub; k++) {
          clicks.push({
            songMs: g.timeMs + ((next - g.timeMs) * k) / sub,
            kind: 'sub',
            beatIndex: i,
            barBeat,
            isBeat: false,
          });
        }
      }
    }
    clicks.sort((a, b) => a.songMs - b.songMs);

    this.cancelFuture(this.ctx.currentTime);
    this.followClicks = clicks;
    this.followPos = position;
    this.followPtr = 0;
    this.lastFollow = null;
    this.followActive = true;
    void this.ctx.resume();
    this.ensureTimer();
  }

  /** Stops follow mode and cancels clicks scheduled in the future. */
  unfollow(): void {
    if (!this.followActive) return;
    this.followActive = false;
    this.followClicks = [];
    this.followPos = null;
    this.lastFollow = null;
    this.cancelFuture(this.ctx.currentTime);
    this.maybeStopTimer();
  }

  /**
   * Tap tempo. Returns the median BPM of the last 4 intervals (also sets `bpm`), or null
   * when there is not enough data. Taps reset after 2 s of idle time.
   */
  tap(): number | null {
    const now = performance.now();
    const last = this.taps[this.taps.length - 1];
    if (last !== undefined && now - last > TAP_RESET_MS) this.taps = [];
    this.taps.push(now);
    if (this.taps.length > TAP_HISTORY) this.taps.shift();
    if (this.taps.length < 2) return null;
    const intervals: number[] = [];
    for (let i = 1; i < this.taps.length; i++) intervals.push(this.taps[i] - this.taps[i - 1]);
    const bpm = clamp(Math.round(60000 / median(intervals)), 20, 300);
    this._bpm = bpm;
    return bpm;
  }

  private accentAt(barBeat: number): Accent {
    return this._accents[barBeat] ?? 'normal';
  }

  private ensureTimer(): void {
    if (this.timer === null) this.timer = setInterval(() => this.tick(), TIMER_MS);
  }

  private maybeStopTimer(): void {
    if (!this._running && !this.followActive && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    const now = this.ctx.currentTime;
    this.pruneFinished(now);
    if (this._running) this.scheduleFree(now);
    if (this.followActive) this.scheduleFollow(now);
  }

  private scheduleFree(now: number): void {
    const sub = this._subdivision;
    const stepS = 60 / this._bpm / sub;
    // After a stall (background tab), resynchronize instead of clicking many steps at once.
    if (this.nextStepTime < now - 0.05) this.nextStepTime = now + 0.02;
    while (this.nextStepTime < now + LOOKAHEAD_S) {
      const t = this.nextStepTime;
      const n = this.stepIndex++;
      this.nextStepTime += stepS;
      const beat = Math.floor(n / sub);
      const s = n % sub;
      const beatIndex = beat - this._countIn * this._beatsPerBar;
      const barBeat = mod(beatIndex, this._beatsPerBar);
      if (s === 0) {
        const accent = this.accentAt(barBeat);
        if (accent !== 'off') this.scheduleClick(t, accent === 'strong' ? 'strong' : 'normal');
        this.emitBeat({ beatIndex, barBeat, ctxTime: t });
      } else {
        this.scheduleClick(t, 'sub');
      }
    }
  }

  private scheduleFollow(now: number): void {
    const pos = this.followPos?.() ?? null;
    if (!pos || !pos.playing || !(pos.rate > 0)) {
      this.cancelFuture(now);
      this.lastFollow = null;
      return;
    }
    const rate = pos.rate;
    const prev = this.lastFollow;
    const jumped =
      prev === null ||
      Math.abs(rate - prev.rate) > 1e-3 ||
      (() => {
        const expected = prev.songMs + ((pos.ctxTime - prev.ctxTime) * 1000 * prev.rate);
        const jump = pos.songMs - expected;
        return jump < -SEEK_BACK_MS || jump > SEEK_FWD_MS;
      })();
    if (jumped) {
      // Drop clicks not yet heard and restart from the predicted current song position.
      this.cancelFuture(now);
      const nowSong = pos.songMs + (now - pos.ctxTime) * 1000 * rate;
      this.followPtr = this.firstClickFrom(nowSong);
    }
    this.lastFollow = pos;

    const horizon = now + LOOKAHEAD_S;
    const clicks = this.followClicks;
    while (this.followPtr < clicks.length) {
      const c = clicks[this.followPtr];
      const t = pos.ctxTime + (c.songMs - pos.songMs) / rate / 1000;
      if (t >= horizon) break;
      this.followPtr++;
      if (t < now - 0.005) continue;
      this.scheduleClick(t, c.kind);
      if (c.isBeat) this.emitBeat({ beatIndex: c.beatIndex, barBeat: c.barBeat, ctxTime: t });
    }
  }

  /** Index of the first follow click at or after `songMs` (binary search). */
  private firstClickFrom(songMs: number): number {
    let lo = 0;
    let hi = this.followClicks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.followClicks[mid].songMs < songMs) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  private emitBeat(evt: BeatEvent): void {
    const delayMs = Math.max(0, (evt.ctxTime - this.ctx.currentTime) * 1000);
    setTimeout(() => this.beat.emit(evt), delayMs);
  }

  private scheduleClick(time: number, kind: ClickKind): void {
    const peak = this._volume * CLICK_LEVEL[kind];
    if (peak <= 0) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = CLICK_FREQ_HZ[kind];
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(peak, time + CLICK_ATTACK_S);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + CLICK_DURATION_S);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(time);
    osc.stop(time + CLICK_DURATION_S + 0.01);
    this.pending.push({ osc, gain, time });
  }

  /** Cancels clicks that have not started yet (time > `from`). */
  private cancelFuture(from: number): void {
    const keep: PendingClick[] = [];
    for (const p of this.pending) {
      if (p.time > from) {
        p.gain.disconnect();
        try {
          p.osc.stop();
        } catch {
          // Already stopped: nothing to cancel.
        }
      } else {
        keep.push(p);
      }
    }
    this.pending = keep;
  }

  private pruneFinished(now: number): void {
    if (this.pending.length === 0) return;
    this.pending = this.pending.filter((p) => p.time + CLICK_DURATION_S + 0.05 > now);
  }

  /** Releases the audio graph. The AudioContext is not closed (the caller owns it). */
  dispose(): void {
    this.stop();
    this.unfollow();
    this.cancelFuture(this.ctx.currentTime);
    this.out.disconnect();
  }
}
