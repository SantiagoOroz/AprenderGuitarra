import { describe, expect, it } from 'vitest';
import { PitchTracker, PITCH_INPUT_LENGTH } from '../src/dsp/pitch';
import { harmonicTone, sine } from './synth';

const SR = 44100;
const N = PITCH_INPUT_LENGTH;

function centsFrom(freq: number, target: number): number {
  return 1200 * Math.log2(freq / target);
}

describe('pitch', () => {
  const tracker = new PitchTracker(SR);

  it.each([
    [82.41, 'E2'],
    [110, 'A2'],
    [196, 'G3'],
    [329.63, 'E4'],
  ])('detects a pure sine at %s Hz (%s) within 5 cents', (freq) => {
    const r = tracker.detect(sine(freq, SR, N));
    expect(r).not.toBeNull();
    expect(Math.abs(centsFrom(r!.freq, freq))).toBeLessThanOrEqual(5);
    expect(r!.clarity).toBeGreaterThanOrEqual(0.9);
  });

  it('still reports the fundamental of a harmonic-rich decaying tone', () => {
    const f0 = 110;
    const tone = harmonicTone(f0, SR, N, { amp: 0.5, harmonics: 6, rolloff: 1, tau: 0.8 });
    const r = tracker.detect(tone);
    expect(r).not.toBeNull();
    expect(Math.abs(centsFrom(r!.freq, f0))).toBeLessThanOrEqual(5);
  });

  it('returns null for silence', () => {
    expect(tracker.detect(new Float32Array(N))).toBeNull();
  });

  it('returns null when the signal is below the RMS threshold', () => {
    expect(tracker.detect(sine(220, SR, N, 0.001))).toBeNull();
  });
});
