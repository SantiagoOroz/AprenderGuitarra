import { getSpectrumAnalyzer, type SpectrumAnalyzer } from './fft';
import { median } from './stats';

export interface OnsetOptions {
  sampleRate: number;
  /** FFT window length (power of two). */
  windowSize: number;
  /** Samples between consecutive analysis frames. */
  hopSize: number;
  /** Threshold multiplier applied to the median of recent flux values. */
  k: number;
  /** Absolute threshold added to the adaptive term. */
  delta: number;
  /** Minimum time between two reported onsets, in ms. */
  minIntervalMs: number;
  /** Number of recent flux values used for the median. */
  historyLength: number;
  /** Log-compression factor: L = log(1 + compression * magnitude). */
  compression: number;
  /**
   * Number of previous frames a bin is compared against (SuperFlux-style: the reference is
   * the per-bin maximum over these frames). Stops interference ripples between harmonics,
   * which otherwise look like onsets on sustained or decaying notes.
   */
  lagFrames: number;
}

export const DEFAULT_ONSET_OPTIONS: Omit<OnsetOptions, 'sampleRate'> = {
  windowSize: 512,
  hopSize: 128,
  k: 1.5,
  delta: 0.5,
  minIntervalMs: 60,
  historyLength: 10,
  compression: 100,
  lagFrames: 4,
};

interface PendingFlux {
  flux: number;
  time: number;
  threshold: number;
}

/**
 * Spectral-flux onset detector. Feed it consecutive sample chunks with the
 * AudioContext time of their first sample; it returns onset times on the same clock.
 *
 * Flux = sum over bins of the positive change in log-compressed magnitude.
 * An onset is a local maximum of flux that exceeds an adaptive threshold
 * (k * median(recent flux) + delta). Because a local maximum needs one more frame to
 * be confirmed, onsets are reported one hop late, but timestamped at their own frame.
 */
export class OnsetDetector {
  readonly options: OnsetOptions;
  private readonly analyzer: SpectrumAnalyzer;
  private readonly ring: Float32Array;
  private readonly window: Float32Array;
  private readonly logCur: Float32Array;
  /** Ring of the log spectra of the last `lagFrames` frames. */
  private readonly past: Float32Array[];
  private pastIdx = 0;
  private pastCount = 0;
  private writeIdx = 0;
  private filled = 0;
  private sinceHop = 0;
  private readonly history: number[] = [];
  private older: PendingFlux | null = null; // frame two steps back
  private previous: PendingFlux | null = null; // frame one step back (candidate)
  private lastOnset = -Infinity;

  constructor(options: Partial<OnsetOptions> & { sampleRate: number }) {
    this.options = { ...DEFAULT_ONSET_OPTIONS, ...options };
    const n = this.options.windowSize;
    this.analyzer = getSpectrumAnalyzer(n);
    this.ring = new Float32Array(n);
    this.window = new Float32Array(n);
    this.logCur = new Float32Array(n / 2 + 1);
    this.past = Array.from({ length: this.options.lagFrames }, () => new Float32Array(n / 2 + 1));
  }

  /**
   * @param chunk consecutive samples
   * @param chunkStart AudioContext time (s) of chunk[0]
   * @returns onset times (s, AudioContext clock) confirmed while processing this chunk
   */
  process(chunk: ArrayLike<number>, chunkStart: number): number[] {
    const out: number[] = [];
    const { sampleRate, windowSize: n, hopSize: hop } = this.options;
    for (let i = 0; i < chunk.length; i++) {
      this.ring[this.writeIdx] = chunk[i];
      this.writeIdx = (this.writeIdx + 1) % n;
      if (this.filled < n) this.filled++;
      this.sinceHop++;
      if (this.filled === n && this.sinceHop >= hop) {
        this.sinceHop = 0;
        // time of the first sample of the newest hop
        const hopStart = chunkStart + (i - (hop - 1)) / sampleRate;
        const onset = this.step(hopStart);
        if (onset !== null) out.push(onset);
      }
    }
    return out;
  }

  /** Called once per hop with the window ending at the newest sample. */
  private step(hopStart: number): number | null {
    const n = this.options.windowSize;
    for (let j = 0; j < n; j++) this.window[j] = this.ring[(this.writeIdx + j) % n];
    const mags = this.analyzer.magnitudes(this.window);
    const { compression } = this.options;
    const hadPast = this.pastCount > 0;

    let flux = 0;
    for (let k = 0; k < mags.length; k++) {
      const l = Math.log1p(compression * mags[k]);
      this.logCur[k] = l;
      if (hadPast) {
        let ref = -Infinity;
        for (let j = 0; j < this.pastCount; j++) {
          const v = this.past[j][k];
          if (v > ref) ref = v;
        }
        const d = l - ref;
        if (d > 0) flux += d;
      }
    }
    this.past[this.pastIdx].set(this.logCur);
    this.pastIdx = (this.pastIdx + 1) % this.past.length;
    if (this.pastCount < this.past.length) this.pastCount++;
    if (!hadPast) return null;

    const current: PendingFlux = { flux, time: hopStart, threshold: this.threshold() };
    let onset: number | null = null;
    const prev = this.previous;
    if (
      prev !== null &&
      prev.flux > prev.threshold &&
      prev.flux >= (this.older?.flux ?? -Infinity) &&
      prev.flux >= current.flux &&
      prev.time - this.lastOnset >= this.options.minIntervalMs / 1000
    ) {
      onset = prev.time;
      this.lastOnset = prev.time;
    }

    this.older = prev;
    this.previous = current;
    this.history.push(flux);
    if (this.history.length > this.options.historyLength) this.history.shift();
    return onset;
  }

  private threshold(): number {
    const { k, delta } = this.options;
    const med = this.history.length ? median(this.history) : 0;
    return k * med + delta;
  }
}
