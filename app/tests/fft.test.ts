import { describe, expect, it } from 'vitest';
import { FFT, SpectrumAnalyzer, magnitudeSpectrum } from '../src/dsp/fft';
import { sine } from './synth';

describe('fft', () => {
  it('finds the 440 Hz peak at the right bin of a 4096-point spectrum', () => {
    const sr = 44100;
    const n = 4096;
    const mags = magnitudeSpectrum(sine(440, sr, n));
    let peak = 0;
    for (let k = 1; k < mags.length; k++) if (mags[k] > mags[peak]) peak = k;
    const expectedBin = Math.round((440 * n) / sr); // 41
    expect(peak).toBe(expectedBin);
    expect((peak * sr) / n).toBeCloseTo(440, -1); // within ~5 Hz (one bin is 10.8 Hz)
  });

  it('matches a naive DFT on a small random-like signal', () => {
    const n = 64;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1);
    const ref: number[] = [];
    for (let k = 0; k < n; k++) {
      let sr = 0;
      let si = 0;
      for (let t = 0; t < n; t++) {
        const a = (-2 * Math.PI * k * t) / n;
        sr += re[t] * Math.cos(a) - im[t] * Math.sin(a);
        si += re[t] * Math.sin(a) + im[t] * Math.cos(a);
      }
      ref.push(Math.hypot(sr, si));
    }
    new FFT(n).transform(re, im);
    for (let k = 0; k < n; k++) expect(Math.hypot(re[k], im[k])).toBeCloseTo(ref[k], 6);
  });

  it('rejects non power-of-two sizes', () => {
    expect(() => new FFT(1000)).toThrow();
  });

  it('spectrum analyzer zero-pads short input', () => {
    const a = new SpectrumAnalyzer(256);
    const mags = a.magnitudes(new Float32Array(10).fill(1));
    expect(mags.length).toBe(129);
  });
});
