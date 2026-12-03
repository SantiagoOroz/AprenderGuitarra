/**
 * Stem player: plays a song's audio (full mix or separated stems) through a Signalsmith
 * Stretch node, so tempo (`playbackRate`) and pitch (`semitones`) change independently
 * without the chipmunk effect.
 *
 * Signal path: Stretch node -> GainNode (master) -> destination. All stems are summed
 * into one stereo buffer that is fed to the node; changing a stem volume re-mixes and
 * replaces the node's buffers while keeping the position and play state.
 *
 * Clocks: `currentTimeMs` and the `time` emitter are in ms of the audio file (song ms at
 * 100 % speed, when the audio is the song's timeline).
 */
import SignalsmithStretch, { type StretchNode } from 'signalsmith-stretch';
import type { StemKind } from '../core/contracts';
import { Emitter } from './emitter';

export type StemSourceKind = StemKind | 'mix';

export interface StemSource {
  kind: StemSourceKind;
  buffer: AudioBuffer;
}

/** Lead time (s) used when scheduling changes, so they apply without a glitch. */
const LEAD_S = 0.02;
/** Interval (s) of the Stretch node's position updates (drives `time` and end detection). */
const TICK_S = 0.03;
const REMIX_DEBOUNCE_MS = 120;
/** Ignore position updates this soon after play() (they may still carry the old position). */
const PLAY_SETTLE_S = 0.1;
const MIN_RATE = 0.1;
const MAX_RATE = 2;
const MAX_SEMITONES = 12;
/** Default volumes: the guitar stem starts muted (the player plays along on it). */
const DEFAULT_VOLUME: Partial<Record<StemSourceKind, number>> = { guitar: 0 };

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class StemPlayer {
  /** Current position in ms of the audio file, emitted about every 30 ms while playing. */
  readonly time = new Emitter<number>();
  /** Emitted when playback reaches the end of the audio without a loop. */
  readonly ended = new Emitter<void>();

  private readonly master: GainNode;
  private readonly ownsContext: boolean;
  private sources = new Map<StemSourceKind, AudioBuffer>();
  private volumes = new Map<StemSourceKind, number>();
  private lengthS = 0;
  private playing = false;
  /** Position (s) while paused or before the first play. */
  private pausedS = 0;
  private rate = 1;
  private semis = 0;
  private loopStartS: number | null = null;
  private playStartedCtx = 0;
  private remixTimer: ReturnType<typeof setTimeout> | null = null;
  /** Serializes buffer replacement so remixes and loads never interleave. */
  private queue: Promise<void> = Promise.resolve();
  private disposed = false;

  private constructor(
    private readonly ctx: AudioContext,
    private readonly node: StretchNode,
    ownsContext: boolean,
  ) {
    this.ownsContext = ownsContext;
    this.master = ctx.createGain();
    this.node.connect(this.master);
    this.master.connect(ctx.destination);
  }

  /**
   * Creates the player. Uses `ctx` when given (the caller then owns it), otherwise creates
   * an AudioContext that `dispose()` closes. Call from a user gesture when creating a context.
   */
  static async create(ctx?: AudioContext): Promise<StemPlayer> {
    const owns = !ctx;
    const actx = ctx ?? new AudioContext();
    const node = await SignalsmithStretch(actx);
    const player = new StemPlayer(actx, node, owns);
    await node.setUpdateInterval(TICK_S, () => player.onTick());
    return player;
  }

  /** Decodes an audio blob with the given context (its sample rate is used). */
  static async decode(ctx: BaseAudioContext, blob: Blob): Promise<AudioBuffer> {
    return ctx.decodeAudioData(await blob.arrayBuffer());
  }

  get context(): AudioContext {
    return this.ctx;
  }

  /** Duration of the loaded audio in ms (0 before load). */
  get backingTrackDuration(): number {
    return this.lengthS * 1000;
  }

  /** Playback speed (1 = normal). Pitch is not affected. */
  get playbackRate(): number {
    return this.rate;
  }

  set playbackRate(value: number) {
    this.rate = clamp(value, MIN_RATE, MAX_RATE);
    this.scheduleChange({ rate: this.rate });
  }

  /** Output gain 0..1. */
  get masterVolume(): number {
    return this.master.gain.value;
  }

  set masterVolume(value: number) {
    this.master.gain.value = clamp(value, 0, 1);
  }

  /** Pitch shift in semitones (-12..12), independent of speed. */
  get semitones(): number {
    return this.semis;
  }

  set semitones(value: number) {
    this.semis = clamp(Math.round(value), -MAX_SEMITONES, MAX_SEMITONES);
    this.scheduleChange({ semitones: this.semis });
  }

  /** Position in ms of the audio file. */
  get currentTimeMs(): number {
    return this.positionS() * 1000;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Kinds currently loaded ('mix' when the full mix is used). */
  get kinds(): StemSourceKind[] {
    return [...this.sources.keys()];
  }

  /**
   * Loads the audio. When any stem is present the stems are used and 'mix' is ignored;
   * otherwise the mix is used. Playback stops and the position goes back to 0.
   */
  async load(sources: StemSource[]): Promise<void> {
    const stems = sources.filter((s) => s.kind !== 'mix');
    const chosen = stems.length > 0 ? stems : sources.filter((s) => s.kind === 'mix');
    if (chosen.length === 0) throw new Error('No hay audio que reproducir.');
    if (this.remixTimer !== null) {
      clearTimeout(this.remixTimer);
      this.remixTimer = null;
    }
    return this.enqueue(async () => {
      this.playing = false;
      this.sources = new Map(chosen.map((s) => [s.kind, s.buffer]));
      this.lengthS = Math.max(...chosen.map((s) => s.buffer.duration));
      this.pausedS = 0;
      await this.rebuildBuffers();
    });
  }

  /** Volume 0..1 of one source kind. Changes are re-mixed after a short debounce. */
  setVolume(kind: StemSourceKind, value: number): void {
    this.volumes.set(kind, clamp(value, 0, 1));
    this.scheduleRemix();
  }

  /** Current volume of a kind (defaults: 1, guitar 0). */
  getVolume(kind: StemSourceKind): number {
    return this.volumes.get(kind) ?? DEFAULT_VOLUME[kind] ?? 1;
  }

  play(): void {
    if (this.disposed || this.playing || this.sources.size === 0) return;
    if (this.pausedS >= this.lengthS - 0.02) this.pausedS = 0;
    void this.ctx.resume();
    this.playing = true;
    this.playStartedCtx = this.ctx.currentTime;
    void this.node.schedule({
      output: this.ctx.currentTime + LEAD_S,
      input: this.pausedS,
      active: true,
      rate: this.rate,
      semitones: this.semis,
    });
  }

  pause(): void {
    if (!this.playing || this.disposed) return;
    this.pausedS = this.node.inputTime;
    this.playing = false;
    void this.node.schedule({ output: this.ctx.currentTime, active: false });
  }

  /** Moves the position (ms of the audio file). Keeps the play state. */
  seekTo(ms: number): void {
    if (this.disposed) return;
    const s = clamp(ms / 1000, 0, this.lengthS);
    if (this.playing) {
      void this.node.schedule({ output: this.ctx.currentTime + LEAD_S, input: s });
    } else {
      this.pausedS = s;
    }
    this.time.emit(s * 1000);
  }

  /**
   * Loops the section [startMs, endMs) of the audio (endMs defaults to the end).
   * Pass null to disable the loop.
   */
  setLoop(startMs: number | null, endMs?: number): void {
    if (startMs === null) {
      this.loopStartS = null;
      this.scheduleChange({ loopStart: 0, loopEnd: 0 });
      return;
    }
    const s = clamp(startMs / 1000, 0, this.lengthS);
    const e = clamp((endMs ?? this.lengthS * 1000) / 1000, 0, this.lengthS);
    if (e <= s) {
      this.setLoop(null);
      return;
    }
    this.loopStartS = s;
    this.scheduleChange({ loopStart: s, loopEnd: e });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.remixTimer !== null) clearTimeout(this.remixTimer);
    this.playing = false;
    void this.node.schedule({ output: this.ctx.currentTime, active: false });
    this.node.disconnect();
    this.master.disconnect();
    if (this.ownsContext) void this.ctx.close();
  }

  /** Position in seconds of the audio file (input time while playing). */
  private positionS(): number {
    return this.playing ? this.node.inputTime : this.pausedS;
  }

  /** Position-preserving change: no `input` is given, so the node keeps its place. */
  private scheduleChange(change: Parameters<StretchNode['schedule']>[0]): void {
    if (this.disposed) return;
    void this.node.schedule({ output: this.ctx.currentTime + LEAD_S, ...change });
  }

  /** Called every TICK_S by the Stretch node with its input time. */
  private onTick(): void {
    if (!this.playing || this.disposed) return;
    if (this.ctx.currentTime < this.playStartedCtx + PLAY_SETTLE_S) return;
    const posS = this.node.inputTime;
    this.time.emit(posS * 1000);
    if (this.loopStartS === null && posS >= this.lengthS - 0.01) {
      this.playing = false;
      this.pausedS = this.lengthS;
      void this.node.schedule({ output: this.ctx.currentTime, active: false });
      this.ended.emit();
    }
  }

  private scheduleRemix(): void {
    if (this.remixTimer !== null) clearTimeout(this.remixTimer);
    this.remixTimer = setTimeout(() => {
      this.remixTimer = null;
      void this.enqueue(() => this.rebuildBuffers());
    }, REMIX_DEBOUNCE_MS);
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const p = this.queue.then(task);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /**
   * Replaces the node's buffers with the current mix, keeping the position and play state.
   * Runs inside the queue.
   */
  private async rebuildBuffers(): Promise<void> {
    if (this.disposed || this.sources.size === 0) return;
    const pos = this.positionS();
    const [left, right] = this.mixChannels();
    await this.node.schedule({ output: this.ctx.currentTime, active: false });
    await this.node.dropBuffers();
    await this.node.addBuffers([left, right]);
    if (this.disposed) return;
    await this.node.schedule({
      output: this.ctx.currentTime + LEAD_S,
      input: pos,
      active: this.playing,
      rate: this.rate,
      semitones: this.semis,
    });
  }

  /** Sums the audible sources into two channels. Mono sources are duplicated to stereo. */
  private mixChannels(): [Float32Array, Float32Array] {
    let len = 0;
    for (const buf of this.sources.values()) len = Math.max(len, buf.length);
    const left = new Float32Array(len);
    const right = new Float32Array(len);
    for (const [kind, buf] of this.sources) {
      const v = this.getVolume(kind);
      if (v <= 0) continue;
      const l = buf.getChannelData(0);
      const r = buf.numberOfChannels > 1 ? buf.getChannelData(1) : l;
      for (let i = 0; i < buf.length; i++) {
        left[i] += v * l[i];
        right[i] += v * r[i];
      }
    }
    return [left, right];
  }
}
