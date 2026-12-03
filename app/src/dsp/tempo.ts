/**
 * Offline tempo and beat estimation for audio-only songs (no tab available).
 *
 * Pipeline:
 * 1. Onset strength envelope: log-compressed spectral flux, 512-sample Hann frames, 5 ms hop.
 * 2. Tempo: autocorrelation of the envelope over 60..200 BPM, weighted by a mild log-Gaussian
 *    prior around 110 BPM. An octave check prefers the faster tempo when its lag is also strong.
 * 3. Beats: dynamic-programming beat tracking (Ellis 2007) with a log-period penalty.
 * 4. Downbeats: every 4th beat, starting from the bar phase with the highest mean onset strength.
 */
import type { AudioBeat } from '../core/contracts';
import { getSpectrumAnalyzer } from './fft';
import { median } from './stats';

export interface TempoOptions {
  /** Default 60. */
  minBpm?: number;
  /** Default 200. */
  maxBpm?: number;
}

export interface TempoEstimate {
  /** Estimated tempo, or 0 when the audio is too short to analyze. */
  bpm: number;
  beats: AudioBeat[];
}

/** Sample rate used for analysis by estimateBeatsFromBuffer. */
const ANALYSIS_RATE = 22050;
const FRAME_SIZE = 512;
const HOP_S = 0.005;
const LOG_COMPRESSION = 100;
const PRIOR_CENTER_BPM = 110;
const PRIOR_WIDTH_OCTAVES = 1;
/** Penalty weight for deviating from the beat period (log ratio squared). */
const BEAT_PENALTY = 50;
const BEATS_PER_BAR = 4;
/** Local-maximum snapping radius in frames (10 ms at 5 ms hop). */
const SNAP_FRAMES = 2;

/**
 * Mixes all channels to mono. For a mono buffer the channel's own array is returned
 * (do not modify it).
 */
export function mixDown(buffer: { numberOfChannels: number; getChannelData(c: number): Float32Array }): Float32Array {
  const channels = buffer.numberOfChannels;
  if (channels === 0) return new Float32Array(0);
  if (channels === 1) return buffer.getChannelData(0);
  const first = buffer.getChannelData(0);
  const out = new Float32Array(first.length);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += data[i];
  }
  const scale = 1 / channels;
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return out;
}

/** Resamples by box averaging (downsampling, a crude anti-alias) or linear interpolation. */
function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const ratio = from / to;
  const n = Math.floor(x.length / ratio);
  const out = new Float32Array(n);
  if (ratio > 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio);
      const b = Math.min(x.length, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      let s = 0;
      for (let j = a; j < b; j++) s += x[j];
      out[i] = s / (b - a);
    }
  } else {
    for (let i = 0; i < n; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(x.length - 1, i0 + 1);
      const frac = pos - i0;
      out[i] = x[i0] * (1 - frac) + x[i1] * frac;
    }
  }
  return out;
}

/** Onset strength per hop: sum of positive changes of the log-compressed magnitude spectrum. */
function onsetEnvelope(x: Float32Array, sampleRate: number): { env: Float32Array; hop: number } {
  const hop = Math.max(1, Math.round(sampleRate * HOP_S));
  const frames = x.length >= FRAME_SIZE ? Math.floor((x.length - FRAME_SIZE) / hop) + 1 : 0;
  const env = new Float32Array(frames);
  const analyzer = getSpectrumAnalyzer(FRAME_SIZE);
  const bins = FRAME_SIZE / 2 + 1;
  const mags = new Float32Array(bins);
  const prevLog = new Float32Array(bins);
  for (let f = 0; f < frames; f++) {
    analyzer.magnitudes(x.subarray(f * hop, f * hop + FRAME_SIZE), mags);
    let flux = 0;
    for (let k = 0; k < bins; k++) {
      const l = Math.log1p(LOG_COMPRESSION * mags[k]);
      if (f > 0) {
        const d = l - prevLog[k];
        if (d > 0) flux += d;
      }
      prevLog[k] = l;
    }
    env[f] = flux;
  }
  return { env, hop };
}

/** Removes the mean and scales to unit variance, in place. */
function standardize(env: Float32Array): void {
  const n = env.length;
  if (n === 0) return;
  let m = 0;
  for (let i = 0; i < n; i++) m += env[i];
  m /= n;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const d = env[i] - m;
    s += d * d;
  }
  const sd = Math.sqrt(s / n) || 1;
  for (let i = 0; i < n; i++) env[i] = (env[i] - m) / sd;
}

/** Normalized autocorrelation at `lag` (the envelope is standardized, so lag 0 gives 1). */
function autocorrelation(env: Float32Array, lag: number): number {
  const n = env.length;
  if (lag >= n) return 0;
  let s = 0;
  for (let t = 0; t < n - lag; t++) s += env[t] * env[t + lag];
  return s / (n - lag);
}

/** Tempo as a fractional lag (frames). */
function estimateTempo(
  env: Float32Array,
  fps: number,
  minBpm: number,
  maxBpm: number,
): { lag: number; bpm: number } | null {
  const lagMin = Math.max(2, Math.floor((60 / maxBpm) * fps));
  const lagMax = Math.min(env.length - 2, Math.ceil((60 / minBpm) * fps) + 1);
  if (lagMax <= lagMin) return null;

  const cache = new Map<number, number>();
  const r = (lag: number): number => {
    let v = cache.get(lag);
    if (v === undefined) {
      v = autocorrelation(env, lag);
      cache.set(lag, v);
    }
    return v;
  };
  const prior = (lag: number): number => {
    const z = Math.log2((60 * fps) / lag / PRIOR_CENTER_BPM) / PRIOR_WIDTH_OCTAVES;
    return Math.exp(-0.5 * z * z);
  };

  let best = lagMin;
  let bestScore = -Infinity;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    const score = r(lag) * prior(lag);
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }

  // Octave check: if the half lag (double tempo) is nearly as strong, prefer the faster tempo.
  // A click track at 150 BPM also has a strong 75 BPM lag (two beats); this resolves it.
  if (r(best) > 0) {
    const half = Math.round(best / 2);
    let h = half;
    for (const c of [half - 1, half + 1]) if (r(c) > r(h)) h = c;
    if (h >= lagMin && r(h) >= 0.5 * r(best)) best = h;
  }

  // Parabolic interpolation for a sub-frame lag.
  const a = r(best - 1);
  const b = r(best);
  const c = r(best + 1);
  const denom = a - 2 * b + c;
  const delta = denom !== 0 ? clamp(0.5 * (a - c) / denom, -0.5, 0.5) : 0;
  const lag = best + delta;
  return { lag, bpm: (60 * fps) / lag };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Dynamic-programming beat tracking. Returns envelope frame indices. */
function trackBeats(env: Float32Array, period: number): number[] {
  const n = env.length;
  if (n === 0) return [];
  const dMin = Math.max(1, Math.round(period / 2));
  const dMax = Math.max(dMin, Math.round(2 * period));
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  for (let t = 0; t < n; t++) {
    let best = -Infinity;
    let bi = -1;
    for (let d = dMin; d <= dMax && d <= t; d++) {
      const tau = t - d;
      const z = Math.log(d / period);
      const s = score[tau] - BEAT_PENALTY * z * z;
      if (s > best) {
        best = s;
        bi = tau;
      }
    }
    if (bi >= 0 && best > 0) {
      score[t] = env[t] + best;
      back[t] = bi;
    } else {
      score[t] = env[t]; // start a new chain here
    }
  }
  let end = 0;
  for (let t = 1; t < n; t++) if (score[t] > score[end]) end = t;
  const path: number[] = [];
  for (let t = end; t >= 0; t = back[t]) path.push(t);
  path.reverse();
  return path;
}

/** Moves each beat to the strongest onset within SNAP_FRAMES. */
function snapToPeaks(env: Float32Array, frames: number[]): number[] {
  return frames.map((f) => {
    let best = f;
    for (let g = Math.max(0, f - SNAP_FRAMES); g <= Math.min(env.length - 1, f + SNAP_FRAMES); g++) {
      if (env[g] > env[best]) best = g;
    }
    return best;
  });
}

/**
 * Estimates tempo and beats of a mono signal.
 * `samples` must be mono at `sampleRate` (use mixDown first). Beat times are in seconds from
 * the start of `samples`.
 */
export function estimateBeats(samples: Float32Array, sampleRate: number, opts: TempoOptions = {}): TempoEstimate {
  const minBpm = opts.minBpm ?? 60;
  const maxBpm = opts.maxBpm ?? 200;
  const { env, hop } = onsetEnvelope(samples, sampleRate);
  standardize(env);
  const fps = sampleRate / hop;
  const tempo = estimateTempo(env, fps, minBpm, maxBpm);
  if (!tempo) return { bpm: 0, beats: [] };

  const frames = snapToPeaks(env, trackBeats(env, tempo.lag));
  const frameTime = (f: number): number => (f * hop + FRAME_SIZE / 2) / sampleRate;

  // Downbeat phase: the bar phase whose beats carry the most onset energy.
  const phaseSum = new Float64Array(BEATS_PER_BAR);
  const phaseCount = new Int32Array(BEATS_PER_BAR);
  frames.forEach((f, i) => {
    phaseSum[i % BEATS_PER_BAR] += env[f];
    phaseCount[i % BEATS_PER_BAR]++;
  });
  let phase = 0;
  for (let p = 1; p < BEATS_PER_BAR; p++) {
    const mean = phaseCount[p] ? phaseSum[p] / phaseCount[p] : -Infinity;
    const bestMean = phaseCount[phase] ? phaseSum[phase] / phaseCount[phase] : -Infinity;
    if (mean > bestMean) phase = p;
  }

  const beats: AudioBeat[] = frames.map((f, i) => ({
    time: frameTime(f),
    downbeat: i % BEATS_PER_BAR === phase,
  }));

  // Refine the tempo from the tracked beat intervals when there are enough of them.
  let bpm = tempo.bpm;
  if (beats.length >= 4) {
    const intervals: number[] = [];
    for (let i = 1; i < beats.length; i++) intervals.push(beats[i].time - beats[i - 1].time);
    const m = median(intervals);
    if (m > 0) bpm = 60 / m;
  }
  return { bpm: Math.round(bpm * 10) / 10, beats };
}

/**
 * Estimates tempo and beats of an AudioBuffer: mixes to mono and downsamples to 22.05 kHz
 * for speed. Beat times are seconds from the start of the buffer.
 */
export function estimateBeatsFromBuffer(buffer: AudioBuffer, opts: TempoOptions = {}): TempoEstimate {
  const mono = mixDown(buffer);
  const x = resample(mono, buffer.sampleRate, ANALYSIS_RATE);
  return estimateBeats(x, ANALYSIS_RATE, opts);
}
