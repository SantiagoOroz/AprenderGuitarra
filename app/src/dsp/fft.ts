/**
 * Iterative radix-2 complex FFT plus a Hann-windowed magnitude spectrum.
 * Real input is fed as a complex signal with zero imaginary part (simple and fast enough).
 */

export class FFT {
  readonly size: number;
  private readonly cosTable: Float64Array;
  private readonly sinTable: Float64Array;
  private readonly bitRev: Uint32Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) {
      throw new RangeError(`FFT size must be a power of two, got ${size}`);
    }
    this.size = size;
    this.cosTable = new Float64Array(size / 2);
    this.sinTable = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      const angle = (-2 * Math.PI * i) / size;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }
    this.bitRev = new Uint32Array(size);
    const bits = Math.log2(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.bitRev[i] = r;
    }
  }

  /** In-place forward transform. */
  transform(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const j = this.bitRev[i];
      if (i < j) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = this.cosTable[k * step];
          const wi = this.sinTable[k * step];
          const a = i + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}

const windowCache = new Map<number, Float64Array>();

/** Symmetric Hann window of length n (cached). */
export function hannWindow(n: number): Float64Array {
  let w = windowCache.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    windowCache.set(n, w);
  }
  return w;
}

/**
 * Magnitude spectrum of the first `size` samples (zero-padded if shorter),
 * Hann-windowed, bins 0..size/2, normalized by `size`.
 */
export class SpectrumAnalyzer {
  readonly size: number;
  private readonly fft: FFT;
  private readonly window: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(size: number) {
    this.size = size;
    this.fft = new FFT(size);
    this.window = hannWindow(size);
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
  }

  magnitudes(input: ArrayLike<number>, out?: Float32Array): Float32Array {
    const n = this.size;
    const len = Math.min(input.length, n);
    for (let i = 0; i < n; i++) {
      this.re[i] = i < len ? input[i] * this.window[i] : 0;
      this.im[i] = 0;
    }
    this.fft.transform(this.re, this.im);
    const result = out ?? new Float32Array(n / 2 + 1);
    for (let k = 0; k <= n / 2; k++) {
      result[k] = Math.hypot(this.re[k], this.im[k]) / n;
    }
    return result;
  }
}

const analyzerCache = new Map<number, SpectrumAnalyzer>();

/** Shared analyzer per size (not re-entrant, fine for single-threaded use). */
export function getSpectrumAnalyzer(size: number): SpectrumAnalyzer {
  let a = analyzerCache.get(size);
  if (!a) {
    a = new SpectrumAnalyzer(size);
    analyzerCache.set(size, a);
  }
  return a;
}

/** Convenience: magnitude spectrum of `input` (length must be a power of two). */
export function magnitudeSpectrum(input: ArrayLike<number>): Float32Array {
  return getSpectrumAnalyzer(input.length).magnitudes(input);
}
