import { describe, expect, it } from 'vitest';
import { OnsetDetector } from '../src/dsp/onset';
import { addInto, harmonicTone, makeRng } from './synth';

const SR = 44100;
const CHUNK = 1024;

describe('onset detector', () => {
  it('finds 4 plucks 500 ms apart within +-15 ms and no extra onsets', () => {
    const total = Math.round(2.8 * SR);
    const signal = new Float32Array(total);
    const rng = makeRng(7);
    for (let i = 0; i < total; i++) signal[i] = 0.002 * rng();

    const truths = [0.3, 0.8, 1.3, 1.8];
    truths.forEach((t) => {
      const len = Math.round(1.5 * SR);
      const pluck = harmonicTone(220, SR, len, { amp: 0.4, harmonics: 5, rolloff: 1.2, tau: 0.35 });
      addInto(signal, pluck, Math.round(t * SR));
    });

    const det = new OnsetDetector({ sampleRate: SR });
    const onsets: number[] = [];
    for (let start = 0; start < total; start += CHUNK) {
      const chunk = signal.subarray(start, Math.min(start + CHUNK, total));
      onsets.push(...det.process(chunk, start / SR));
    }

    expect(onsets.length).toBe(truths.length);
    truths.forEach((t, i) => {
      expect(Math.abs(onsets[i] - t)).toBeLessThanOrEqual(0.015);
    });
  });

  it('reports nothing for near-silence', () => {
    const rng = makeRng(99);
    const det = new OnsetDetector({ sampleRate: SR });
    const out: number[] = [];
    for (let s = 0; s < 2 * SR; s += CHUNK) {
      const chunk = new Float32Array(CHUNK);
      for (let i = 0; i < CHUNK; i++) chunk[i] = 0.002 * rng();
      out.push(...det.process(chunk, s / SR));
    }
    expect(out).toEqual([]);
  });
});
