import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { generateWarmup, type WarmupKind } from '../src/practice/warmup';

const KINDS: WarmupKind[] = ['escala', 'arpegios', 'cambios', 'cromatico', 'mixto'];
const LEVELS = [1, 2, 3] as const;

function parse(alphaTex: string): alphaTab.model.Score {
  return alphaTab.importer.ScoreLoader.loadAlphaTex(alphaTex);
}

function beatsPerBar(score: alphaTab.model.Score): alphaTab.model.Beat[][] {
  const bars = score.tracks[0].staves[0].bars;
  return bars.map((bar) => bar.voices[0].beats);
}

describe('generateWarmup', () => {
  it('parses for every kind and level, with the requested bars, tempo and title', () => {
    for (const kind of KINDS) {
      for (const level of LEVELS) {
        const w = generateWarmup({ kind, bpm: 90, bars: 6, seed: 7, level });
        const score = parse(w.alphaTex);
        expect(score.masterBars.length, `${kind} L${level}`).toBe(6);
        expect(score.tempo, `${kind} L${level}`).toBe(90);
        expect(score.title, `${kind} L${level}`).toBe(w.title);
        expect(w.title.length).toBeGreaterThan(0);
        expect(w.description).toMatch(/BPM/);
        expect(w.description.length).toBeGreaterThan(0);
      }
    }
  });

  it('gives every bar exactly four quarter notes at level 1 for scales and chromatic', () => {
    for (const kind of ['escala', 'cromatico'] as const) {
      const bars = beatsPerBar(parse(generateWarmup({ kind, bpm: 80, bars: 4, seed: 3, level: 1 }).alphaTex));
      for (const beats of bars) {
        expect(beats.length, kind).toBe(4);
        expect(beats.every((b) => b.duration === 4), kind).toBe(true);
      }
    }
  });

  it('uses eighth notes from level 2 on for scales', () => {
    const bars = beatsPerBar(parse(generateWarmup({ kind: 'escala', bpm: 80, bars: 3, seed: 3, level: 2 }).alphaTex));
    for (const beats of bars) {
      expect(beats.length).toBe(8);
      expect(beats.every((b) => b.duration === 8)).toBe(true);
    }
  });

  it('plays chord changes as whole-note strums at level 1 and eighth-note strums at level 3', () => {
    const l1 = beatsPerBar(parse(generateWarmup({ kind: 'cambios', bpm: 80, bars: 4, seed: 5, level: 1 }).alphaTex));
    for (const beats of l1) {
      expect(beats.length).toBe(1);
      expect(beats[0].duration).toBe(1);
      expect(beats[0].notes.length).toBeGreaterThanOrEqual(4);
    }
    const l3 = beatsPerBar(parse(generateWarmup({ kind: 'cambios', bpm: 80, bars: 2, seed: 5, level: 3 }).alphaTex));
    for (const beats of l3) {
      expect(beats.length).toBe(8);
      expect(beats.every((b) => b.duration === 8 && b.notes.length >= 4)).toBe(true);
    }
  });

  it('plays the chromatic 1-2-3-4 ladder as consecutive frets on one string', () => {
    const score = parse(generateWarmup({ kind: 'cromatico', bpm: 80, bars: 2, seed: 11, level: 1 }).alphaTex);
    const beats = beatsPerBar(score)[0];
    const pitches = beats.map((b) => b.notes[0].realValue);
    expect(pitches[1]).toBe(pitches[0] + 1);
    expect(pitches[2]).toBe(pitches[1] + 1);
    expect(pitches[3]).toBe(pitches[2] + 1);
    const strings = beats.map((b) => b.notes[0].string);
    expect(new Set(strings).size).toBe(1);
  });

  it('starts the chromatic exercise on the 6th string at fret 1 to 9 (pitch 41 to 49)', () => {
    // The first bar of the chromatic exercise is always on the low E string (string 6 in alphaTex).
    const score = parse(generateWarmup({ kind: 'cromatico', bpm: 80, bars: 1, seed: 2, level: 1 }).alphaTex);
    const first = beatsPerBar(score)[0][0].notes[0];
    expect(first.realValue).toBeGreaterThanOrEqual(41);
    expect(first.realValue).toBeLessThanOrEqual(49);
  });

  it('keeps every fret within 0..12', () => {
    for (const kind of KINDS) {
      for (const level of LEVELS) {
        const score = parse(generateWarmup({ kind, bpm: 90, bars: 8, seed: 21, level }).alphaTex);
        for (const beats of beatsPerBar(score)) {
          for (const beat of beats) for (const n of beat.notes) {
            expect(n.fret >= 0 && n.fret <= 12, `${kind} L${level} fret ${n.fret}`).toBe(true);
          }
        }
      }
    }
  });

  it('gives the same text for the same seed and different text for other seeds', () => {
    const a = generateWarmup({ kind: 'mixto', bpm: 100, bars: 8, seed: 42, level: 2 });
    const b = generateWarmup({ kind: 'mixto', bpm: 100, bars: 8, seed: 42, level: 2 });
    expect(a.alphaTex).toBe(b.alphaTex);
    const others = [1, 2, 3, 4, 5].map(
      (seed) => generateWarmup({ kind: 'mixto', bpm: 100, bars: 8, seed, level: 2 }).alphaTex,
    );
    expect(others.some((t) => t !== a.alphaTex)).toBe(true);
  });

  it('clamps bars and bpm to their ranges', () => {
    const score = parse(generateWarmup({ kind: 'arpegios', bpm: 500, bars: 0, seed: 1 }).alphaTex);
    expect(score.masterBars.length).toBe(1);
    expect(score.tempo).toBe(300);
  });
});
