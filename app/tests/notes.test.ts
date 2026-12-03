import { describe, expect, it } from 'vitest';
import {
  centsOff,
  fretToMidi,
  freqToMidi,
  midiToFreq,
  midiToName,
  nameToMidi,
  nearestNote,
} from '../src/music/notes';

describe('notes', () => {
  it('round-trips frequency <-> midi', () => {
    for (let m = 28; m <= 90; m++) {
      expect(freqToMidi(midiToFreq(m, 440), 440)).toBeCloseTo(m, 9);
      expect(freqToMidi(midiToFreq(m, 432), 432)).toBeCloseTo(m, 9);
    }
    expect(midiToFreq(69)).toBeCloseTo(440, 9);
    expect(midiToFreq(69, 432)).toBeCloseTo(432, 9);
  });

  it('round-trips midi <-> name', () => {
    for (let m = 28; m <= 90; m++) {
      expect(nameToMidi(midiToName(m))).toBe(m);
    }
    expect(midiToName(40)).toBe('E2');
    expect(midiToName(64)).toBe('E4');
    expect(midiToName(60)).toBe('C4');
    expect(midiToName(61)).toBe('C#4');
    expect(midiToName(40, { spanish: true })).toBe('Mi2');
  });

  it('maps frets to MIDI in standard tuning', () => {
    expect(fretToMidi(6, 0)).toBe(40);
    expect(fretToMidi(1, 0)).toBe(64);
    expect(fretToMidi(5, 2)).toBe(47); // B2
    expect(fretToMidi(4, 5)).toBe(55); // G3
  });

  it('measures cents off target', () => {
    const f = midiToFreq(57) * 2 ** (13 / 1200);
    expect(centsOff(f, 57)).toBeCloseTo(13, 6);
    const near = nearestNote(midiToFreq(45) * 2 ** (-7 / 1200));
    expect(near.name).toBe('A2');
    expect(near.cents).toBeCloseTo(-7, 6);
  });
});
