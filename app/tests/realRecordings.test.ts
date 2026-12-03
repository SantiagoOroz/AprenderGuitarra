import { describe, expect, it } from 'vitest';
import { InputFilter, type HumHz } from '../src/dsp/filters';
import { PitchTracker, PITCH_INPUT_LENGTH, type PitchAnalysis } from '../src/dsp/pitch';
import { autoGate } from '../src/dsp/gate';
import { detectHum, measureGuitar, SILENCE_S, SUSTAIN_MIN_S } from '../src/dsp/diagnostics';
import { freqToMidi, midiToName } from '../src/music/notes';
import { existsSync } from 'node:fs';
import { fixturePath, readWav16 } from './wav';

// The recordings are personal and stay out of the public repo: skip when they are missing.
const HAS_FIXTURES = existsSync(fixturePath('rec374-celular-audiorelay.wav'));

const FRAME = PITCH_INPUT_LENGTH;
const HOP = 1024;

/** Offline version of the live pipeline: optional filter, frames, auto gate, analysis. */
function runPipeline(
  samples: Float32Array,
  sampleRate: number,
  humHz: HumHz | null,
): { analyses: PitchAnalysis[]; rms: number[]; gate: number; floor: number } {
  const input = humHz === null ? samples : new InputFilter({ sampleRate, humHz }).process(samples);
  const frames: Float32Array[] = [];
  for (let end = FRAME; end <= input.length; end += HOP) frames.push(input.subarray(end - FRAME, end));
  const tracker = new PitchTracker(sampleRate);
  const rmsAll = frames.map((f) => {
    let s = 0;
    for (let i = 0; i < f.length; i++) s += f[i] * f[i];
    return Math.sqrt(s / f.length);
  });
  const sorted = [...rmsAll].sort((a, b) => a - b);
  const floor = sorted[Math.floor(0.1 * (sorted.length - 1))];
  const gate = autoGate(floor);
  tracker.rmsThreshold = gate;
  const analyses = frames.map((f) => tracker.analyze(f));
  return { analyses, rms: rmsAll, gate, floor };
}

/** Frames whose reading rounds to the given MIDI note. */
function countNote(analyses: PitchAnalysis[], midi: number): number {
  return analyses.filter((a) => a.reading !== null && Math.round(freqToMidi(a.reading.freq)) === midi).length;
}

const E2 = 40;
const A2 = 45;
const D3 = 50;
const G3 = 55;
const B3 = 59;
const E4 = 64;

describe.skipIf(!HAS_FIXTURES)('real recordings (offline pipeline)', () => {
  it('rec374 (phone, AudioRelay): every open string is detected in >= 5 frames', () => {
    const { samples, sampleRate } = readWav16(fixturePath('rec374-celular-audiorelay.wav'));
    const { analyses, gate, floor } = runPipeline(samples, sampleRate, 50);
    const counts = Object.fromEntries(
      [E2, A2, D3, G3, B3, E4].map((m) => [midiToName(m), countNote(analyses, m)]),
    );
    console.info(`rec374 gate=${gate.toFixed(5)} floor=${floor.toFixed(5)} frames per note`, counts);
    for (const m of [E2, A2, D3, G3, B3, E4]) {
      expect(countNote(analyses, m), midiToName(m)).toBeGreaterThanOrEqual(5);
    }
  });

  it('rec373 (headset, enhancements off, 50 Hz hum): A2 >= 10 frames and D3 >= 5 with the filter', () => {
    const { samples, sampleRate } = readWav16(fixturePath('rec373-auricular-sin-mejoras.wav'));
    const { analyses, gate, floor } = runPipeline(samples, sampleRate, 50);
    const a2 = countNote(analyses, A2);
    const d3 = countNote(analyses, D3);
    console.info(`rec373 filtered gate=${gate.toFixed(5)} floor=${floor.toFixed(5)} A2=${a2} D3=${d3}`);
    expect(a2).toBeGreaterThanOrEqual(10);
    expect(d3).toBeGreaterThanOrEqual(5);
  });

  it('rec373 without the filter: fewer A2 frames, and the hum drags pitchy to 55 Hz (documents the bug)', () => {
    const { samples, sampleRate } = readWav16(fixturePath('rec373-auricular-sin-mejoras.wav'));
    const raw = runPipeline(samples, sampleRate, null);
    const filtered = runPipeline(samples, sampleRate, 50);
    const rawA2 = countNote(raw.analyses, A2);
    const filtA2 = countNote(filtered.analyses, A2);
    // Octave error: 55 Hz (A1) readings, rejected by the 60 Hz minimum.
    const octaveErr = raw.analyses.filter((a) => a.raw.freq > 50 && a.raw.freq < 58 && a.reason === 'range').length;
    console.info(`rec373 A2 raw=${rawA2} filtered=${filtA2} 55Hz-range-frames raw=${octaveErr}`);
    expect(rawA2).toBeLessThan(filtA2);
    expect(octaveErr).toBeGreaterThan(5);
  });

  it('rec373 hum detection finds 50 Hz in the silence at the start', () => {
    const { samples, sampleRate } = readWav16(fixturePath('rec373-auricular-sin-mejoras.wav'));
    const silence = samples.subarray(0, Math.round(SILENCE_S * sampleRate));
    const det = detectHum(silence, sampleRate);
    console.info(`rec373 hum db50=${det.db50.toFixed(1)} db60=${det.db60.toFixed(1)} -> ${det.humHz}`);
    expect(det.humHz).toBe(50);
  });

  it('rec368 (headset, enhancements on): sustain of the loudest peak is < SUSTAIN_MIN_S', () => {
    const { samples, sampleRate } = readWav16(fixturePath('rec368-auricular-con-mejoras.wav'));
    const { analyses, rms, floor } = runPipeline(samples, sampleRate, 50);
    const reasons = analyses.map((a) => a.reason);
    const m = measureGuitar(rms, reasons, HOP / sampleRate, floor);
    console.info('rec368', m);
    expect(m).not.toBeNull();
    expect(m!.sustainS).toBeLessThan(SUSTAIN_MIN_S);
  });

  it('rec374 (phone): sustain of the loudest peak is > SUSTAIN_MIN_S', () => {
    const { samples, sampleRate } = readWav16(fixturePath('rec374-celular-audiorelay.wav'));
    const { analyses, rms, floor } = runPipeline(samples, sampleRate, 50);
    const reasons = analyses.map((a) => a.reason);
    const m = measureGuitar(rms, reasons, HOP / sampleRate, floor);
    console.info('rec374', m);
    expect(m).not.toBeNull();
    expect(m!.sustainS).toBeGreaterThan(SUSTAIN_MIN_S);
  });
});
