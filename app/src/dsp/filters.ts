/**
 * Input conditioning for the microphone: a 4th-order Butterworth high-pass (removes rumble
 * and most of the 50 Hz hum energy) followed by narrow notches at the mains hum and its
 * first two harmonics. Everything downstream (tuner, tests, onsets, chroma) sees this audio.
 */

/** Mains hum to remove, or 'off'. */
export type HumHz = 50 | 60 | 'off';

export type BiquadType = 'highpass' | 'notch';

/**
 * Second-order IIR section (RBJ audio-EQ cookbook), Transposed Direct Form II.
 * Stateful: consecutive calls to `process` continue the same signal.
 */
export class Biquad {
  private readonly b0: number;
  private readonly b1: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;
  private z1 = 0;
  private z2 = 0;

  constructor(type: BiquadType, sampleRate: number, f0: number, q: number) {
    if (!(f0 > 0 && f0 < sampleRate / 2)) {
      throw new RangeError(`Frecuencia de filtro fuera de rango: ${f0} Hz`);
    }
    const w0 = (2 * Math.PI * f0) / sampleRate;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    let b0: number;
    let b1: number;
    let b2: number;
    if (type === 'highpass') {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
    } else {
      b0 = 1;
      b1 = -2 * cos;
      b2 = 1;
    }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  /** Filters `buf` and returns a new array of the same length. */
  process(buf: Float32Array): Float32Array {
    const out = new Float32Array(buf.length);
    let z1 = this.z1;
    let z2 = this.z2;
    for (let i = 0; i < buf.length; i++) {
      const x = buf[i];
      const y = this.b0 * x + z1;
      z1 = this.b1 * x - this.a1 * y + z2;
      z2 = this.b2 * x - this.a2 * y;
      out[i] = y;
    }
    this.z1 = z1;
    this.z2 = z2;
    return out;
  }

  reset(): void {
    this.z1 = 0;
    this.z2 = 0;
  }
}

export interface InputFilterOptions {
  sampleRate: number;
  humHz: HumHz;
  /** High-pass corner (Hz). Default 65: below the lowest guitar note (E2 = 82.4 Hz). */
  highpassHz?: number;
}

/** Notch quality: narrow enough to leave neighbouring guitar notes alone. */
const NOTCH_Q = 30;
/** Butterworth Q values for a 4th-order high-pass (two cascaded sections). */
const BUTTERWORTH4_Q: readonly [number, number] = [0.5412, 1.3066];

/** Cascade: high-pass (two sections) + notches at humHz, 2*humHz, 3*humHz. */
export class InputFilter {
  private readonly stages: Biquad[] = [];

  constructor(options: InputFilterOptions) {
    const { sampleRate, humHz } = options;
    const hp = options.highpassHz ?? 65;
    for (const q of BUTTERWORTH4_Q) this.stages.push(new Biquad('highpass', sampleRate, hp, q));
    if (humHz !== 'off') {
      for (const harmonic of [1, 2, 3]) {
        const f = humHz * harmonic;
        if (f < sampleRate / 2) this.stages.push(new Biquad('notch', sampleRate, f, NOTCH_Q));
      }
    }
  }

  process(buf: Float32Array): Float32Array {
    let x = buf;
    for (const s of this.stages) x = s.process(x);
    return x;
  }

  reset(): void {
    for (const s of this.stages) s.reset();
  }
}
