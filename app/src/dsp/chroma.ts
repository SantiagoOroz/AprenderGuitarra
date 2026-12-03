import { getSpectrumAnalyzer } from './fft';

export const CHROMA_MIN_HZ = 70;
export const CHROMA_MAX_HZ = 2000;

/** Peaks weaker than this fraction of the strongest peak are ignored (noise floor). */
const PEAK_FLOOR = 0.02;

/**
 * 12-bin chroma (pitch classes, 0 = C) from a magnitude spectrum.
 *
 * Works on spectral PEAKS, not raw bins: with a 4096-point FFT at 48 kHz a bin is 11.7 Hz
 * wide, more than a semitone below ~200 Hz, so mapping each bin to its nearest note smears
 * low notes into their neighbours (B2 at 123 Hz falls between the "A#" bin at 117 Hz and the
 * "C" bin at 129 Hz). Each local maximum's true frequency is estimated by parabolic
 * interpolation of the log magnitudes, and its magnitude goes to that pitch class.
 * Only peaks between CHROMA_MIN_HZ and CHROMA_MAX_HZ count. Normalized so the maximum is 1.
 */
export function chromaFromMagnitudes(
  mags: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  a4 = 440,
): Float64Array {
  const chroma = new Float64Array(12);
  const binHz = sampleRate / fftSize;
  const kLo = Math.max(1, Math.floor(CHROMA_MIN_HZ / binHz) - 1);
  const kHi = Math.min(mags.length - 2, Math.ceil(CHROMA_MAX_HZ / binHz) + 1);
  let peakMax = 0;
  for (let k = kLo; k <= kHi; k++) {
    if (mags[k] > mags[k - 1] && mags[k] >= mags[k + 1] && mags[k] > peakMax) peakMax = mags[k];
  }
  if (peakMax <= 0) return chroma;
  const floor = peakMax * PEAK_FLOOR;
  const ln = (v: number): number => Math.log(Math.max(v, 1e-12));
  for (let k = kLo; k <= kHi; k++) {
    const b = mags[k];
    if (b <= floor || !(b > mags[k - 1] && b >= mags[k + 1])) continue;
    const a = ln(mags[k - 1]);
    const c = ln(mags[k + 1]);
    const denom = a - 2 * ln(b) + c;
    const delta = denom < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    const f = (k + delta) * binHz;
    if (f < CHROMA_MIN_HZ || f > CHROMA_MAX_HZ) continue;
    const midi = 69 + 12 * Math.log2(f / a4);
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    chroma[pc] += b;
  }
  let max = 0;
  for (const v of chroma) if (v > max) max = v;
  if (max > 0) for (let i = 0; i < 12; i++) chroma[i] /= max;
  return chroma;
}

/** Chroma of a power-of-two sized block of samples (Hann window). */
export function chromaFromSamples(
  samples: ArrayLike<number>,
  sampleRate: number,
  a4 = 440,
): Float64Array {
  const analyzer = getSpectrumAnalyzer(samples.length);
  return chromaFromMagnitudes(analyzer.magnitudes(samples), sampleRate, samples.length, a4);
}

/** Element-wise mean of several chroma vectors. */
export function averageChroma(frames: readonly ArrayLike<number>[]): Float64Array {
  const out = new Float64Array(12);
  if (frames.length === 0) return out;
  for (const f of frames) for (let i = 0; i < 12; i++) out[i] += f[i];
  for (let i = 0; i < 12; i++) out[i] /= frames.length;
  return out;
}
