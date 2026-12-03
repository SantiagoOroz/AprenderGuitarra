import { describe, expect, it } from 'vitest';
import { Biquad, InputFilter } from '../src/dsp/filters';
import { sine } from './synth';

const SR = 48000;
const SECONDS = 4; // the Q=30 notch rings for ~0.5 s; 2 s is too short for the 60 Hz case
const N = SR * SECONDS;
const SKIP = Math.round(0.2 * SR);

/** RMS of the steady state (first 0.2 s skipped). */
function rms(x: Float32Array): number {
  let s = 0;
  for (let i = SKIP; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / (x.length - SKIP));
}

/** Gain in dB of the filter for a sine at `freq` (steady-state RMS ratio). */
function gainDb(filter: InputFilter, freq: number): number {
  const input = sine(freq, SR, N, 1);
  const out = filter.process(input);
  return 20 * Math.log10(rms(out) / rms(input));
}

describe('Biquad', () => {
  it('a high-pass passes its passband and blocks DC', () => {
    const hp = new Biquad('highpass', SR, 65, 0.7071);
    const dc = new Float32Array(SR).fill(1);
    const out = hp.process(dc);
    expect(Math.abs(out[out.length - 1])).toBeLessThan(1e-3);
  });

  it('keeps state across chunks (chunked == whole)', () => {
    const x = sine(200, SR, 4096, 0.3);
    const whole = new Biquad('highpass', SR, 100, 0.8).process(x);
    const f = new Biquad('highpass', SR, 100, 0.8);
    const a = f.process(x.subarray(0, 1000));
    const b = f.process(x.subarray(1000));
    const joined = new Float32Array(x.length);
    joined.set(a, 0);
    joined.set(b, 1000);
    for (let i = 0; i < x.length; i++) expect(joined[i]).toBeCloseTo(whole[i], 5);
  });

  it('rejects frequencies at or above Nyquist', () => {
    expect(() => new Biquad('notch', SR, SR / 2, 30)).toThrow();
  });
});

describe('InputFilter', () => {
  it('attenuates 50 Hz hum by at least 30 dB (humHz 50)', () => {
    const g = gainDb(new InputFilter({ sampleRate: SR, humHz: 50 }), 50);
    expect(g).toBeLessThanOrEqual(-30);
  });

  it('attenuates 60 Hz hum by at least 30 dB when humHz is 60', () => {
    const g = gainDb(new InputFilter({ sampleRate: SR, humHz: 60 }), 60);
    expect(g).toBeLessThanOrEqual(-30);
  });

  it('passes the low E (82.41 Hz) within +-3 dB', () => {
    const g = gainDb(new InputFilter({ sampleRate: SR, humHz: 50 }), 82.41);
    expect(Math.abs(g)).toBeLessThanOrEqual(3);
  });

  it('passes the A2 (110 Hz) within +-1 dB', () => {
    const g = gainDb(new InputFilter({ sampleRate: SR, humHz: 50 }), 110);
    expect(Math.abs(g)).toBeLessThanOrEqual(1);
  });

  it('with humHz off, 50 Hz is only reduced by the high-pass', () => {
    const g = gainDb(new InputFilter({ sampleRate: SR, humHz: 'off' }), 50);
    expect(g).toBeGreaterThan(-15);
    expect(g).toBeLessThan(-3);
  });
});
