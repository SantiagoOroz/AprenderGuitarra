import { describe, expect, it } from 'vitest';
import { verifyChord, verifyNote } from '../src/music/verify';
import { midiToFreq } from '../src/music/notes';
import { CHORD_TEMPLATES } from '../src/music/chords';

const E2 = 40;
const freqCents = (midi: number, cents: number) => midiToFreq(midi) * 2 ** (cents / 1200);
const reading = (midi: number, cents: number) => ({ freq: freqCents(midi, cents) });

describe('verifyNote', () => {
  it('accepts 3 consecutive readings on the expected note', () => {
    const r = verifyNote(E2, [reading(E2, 2), reading(E2, -3), reading(E2, 1)]);
    expect(r.ok).toBe(true);
    expect(r.detectedMidi).toBe(E2);
    expect(Math.abs(r.cents!)).toBeLessThan(2); // median of +2, -3, +1 cents
  });

  it('rejects fewer than 3 consecutive in-tolerance readings', () => {
    const r = verifyNote(E2, [reading(E2, 0), null, reading(E2, 0), reading(E2, 0)]);
    expect(r.ok).toBe(false);
  });

  it('accepts exactly within tolerance but rejects just outside (40 cents)', () => {
    const inside = verifyNote(E2, [reading(E2, 39.5), reading(E2, 39.5), reading(E2, 39.5)]);
    expect(inside.ok).toBe(true);
    const outside = verifyNote(E2, [reading(E2, 40.5), reading(E2, 40.5), reading(E2, 40.5)]);
    expect(outside.ok).toBe(false);
    expect(outside.detectedMidi).toBe(E2);
    expect(outside.cents).toBeCloseTo(40.5, 3);
  });

  it('respects a custom tolerance', () => {
    const readings = [reading(E2, 12), reading(E2, 12), reading(E2, 12)];
    expect(verifyNote(E2, readings, { toleranceCents: 10 }).ok).toBe(false);
    expect(verifyNote(E2, readings, { toleranceCents: 15 }).ok).toBe(true);
  });

  it('rejects the octave unless allowed', () => {
    const up = [reading(E2 + 12, 0), reading(E2 + 12, 0), reading(E2 + 12, 0)];
    expect(verifyNote(E2, up).ok).toBe(false);
    expect(verifyNote(E2, up, { allowOctave: true }).ok).toBe(true);
  });

  it('rejects a wrong note', () => {
    const wrong = [reading(E2 + 2, 0), reading(E2 + 2, 0), reading(E2 + 2, 0)];
    const r = verifyNote(E2, wrong);
    expect(r.ok).toBe(false);
    expect(r.detectedMidi).toBe(E2 + 2);
  });

  it('returns no detection for empty or all-null input', () => {
    expect(verifyNote(E2, [])).toEqual({ ok: false, detectedMidi: null, cents: null });
    expect(verifyNote(E2, [null, null])).toEqual({ ok: false, detectedMidi: null, cents: null });
  });
});

describe('verifyChord', () => {
  const template = (name: 'E' | 'Em' | 'A' | 'Am' | 'C') => Array.from(CHORD_TEMPLATES[name]);

  it('is ok when the expected chord is top-1', () => {
    const r = verifyChord('E', [template('E'), template('E')]);
    expect(r.ok).toBe(true);
    expect(r.rank).toBe(1);
    expect(r.scores[0].chord).toBe('E');
  });

  it('is ok when the expected chord is within margin of the top candidate', () => {
    // Em with a faint G# added: E is runner-up, about 0.085 cosine below Em.
    const chroma = template('Em');
    chroma[8] += 0.15; // G#
    expect(verifyChord('E', [chroma], { margin: 0.1 })).toMatchObject({ ok: true, rank: 2 });
    expect(verifyChord('E', [chroma], { margin: 0.05 })).toMatchObject({ ok: false, rank: 2 });
  });

  it('fails when a different chord clearly wins', () => {
    const r = verifyChord('Am', [template('C'), template('C')], { margin: 0.05 });
    expect(r.ok).toBe(false);
    expect(r.rank).toBeGreaterThan(1);
    expect(r.scores[0].chord).not.toBe('Am');
  });

  it('fails with no data', () => {
    expect(verifyChord('G', []).ok).toBe(false);
  });
});
