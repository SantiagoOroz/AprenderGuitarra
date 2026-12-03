import { describe, expect, it } from 'vitest';
import { estimateBeats, mixDown } from '../src/dsp/tempo';
import { makeRng } from './synth';

const SR = 22050;
const SECONDS = 20;
const FIRST_BEAT_S = 0.3;

/** Noise-burst click track: one 20 ms decaying burst per beat. Returns true beat times. */
function clickTrack(bpm: number): { samples: Float32Array; beats: number[] } {
  const n = Math.round(SECONDS * SR);
  const samples = new Float32Array(n);
  const rng = makeRng(7);
  const burst = Math.round(0.02 * SR);
  const tau = 0.004 * SR;
  const beats: number[] = [];
  const period = 60 / bpm;
  for (let t = FIRST_BEAT_S; t < SECONDS - 0.1; t += period) {
    beats.push(t);
    const start = Math.round(t * SR);
    for (let j = 0; j < burst && start + j < n; j++) {
      samples[start + j] += 0.8 * rng() * Math.exp(-j / tau);
    }
  }
  return { samples, beats };
}

describe('tempo estimation on click tracks', () => {
  for (const bpm of [90, 120, 150]) {
    it(`finds ${bpm} BPM and the beat positions`, () => {
      const { samples, beats: truth } = clickTrack(bpm);
      const result = estimateBeats(samples, SR);

      expect(Math.abs(result.bpm - bpm) / bpm).toBeLessThan(0.02);

      let matched = 0;
      for (const t of truth) {
        const near = result.beats.some((b) => Math.abs(b.time - t) <= 0.03);
        if (near) matched++;
      }
      expect(matched / truth.length).toBeGreaterThanOrEqual(0.9);
    });
  }

  it('mixes stereo down to mono by averaging channels', () => {
    const channels = [new Float32Array([1, 0, -1]), new Float32Array([0, 1, 1])];
    const mono = mixDown({ numberOfChannels: 2, getChannelData: (c) => channels[c] });
    expect(Array.from(mono)).toEqual([0.5, 0.5, 0]);
  });
});
