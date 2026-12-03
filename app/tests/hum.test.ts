import { describe, expect, it } from 'vitest';
import { InputFilter } from '../src/dsp/filters';
import { PitchTracker, PITCH_INPUT_LENGTH } from '../src/dsp/pitch';
import { sine } from './synth';

const SR = 48000;
const N = PITCH_INPUT_LENGTH;
const HOP = 1024;
const E2 = 82.41;

/** Mains hum (RMS 0.02) plus a low E2 tone (RMS 0.01). */
function humAndTone(seconds: number): Float32Array {
  const total = Math.round(seconds * SR);
  const hum = sine(50, SR, total, 0.02 * Math.SQRT2);
  const tone = sine(E2, SR, total, 0.01 * Math.SQRT2);
  for (let i = 0; i < total; i++) hum[i] += tone[i];
  return hum;
}

function centsFrom(freq: number, target: number): number {
  return 1200 * Math.log2(freq / target);
}

/** Pitch readings for every hop, using a 4096-sample window ending at each hop. */
function framesReadings(signal: Float32Array, tracker: PitchTracker): ReturnType<PitchTracker['detect']>[] {
  const out: ReturnType<PitchTracker['detect']>[] = [];
  for (let end = N; end <= signal.length; end += HOP) {
    out.push(tracker.detect(signal.subarray(end - N, end)));
  }
  return out;
}

describe('pitch with mains hum', () => {
  it('unfiltered: the hum pulls detections away from E2 in most frames', () => {
    const readings = framesReadings(humAndTone(2), new PitchTracker(SR, { rmsThreshold: 0.002 }));
    const e2 = readings.filter((r) => r !== null && Math.abs(centsFrom(r.freq, E2)) <= 10).length;
    expect(e2 / readings.length).toBeLessThan(0.5);
  });

  it('filtered: at least 80 % of frames detect E2 within 10 cents', () => {
    const filtered = new InputFilter({ sampleRate: SR, humHz: 50 }).process(humAndTone(2));
    const readings = framesReadings(filtered, new PitchTracker(SR, { rmsThreshold: 0.002 }));
    const e2 = readings.filter((r) => r !== null && Math.abs(centsFrom(r.freq, E2)) <= 10).length;
    expect(e2 / readings.length).toBeGreaterThanOrEqual(0.8);
  });
});
