import { describe, expect, it } from 'vitest';
import { chromaFromSamples } from '../src/dsp/chroma';
import { ALL_CHORDS, CHORD_VOICINGS, mostSimilarChord, rankChords, type ChordName } from '../src/music/chords';
import { fretToMidi, midiToFreq, type StringNumber } from '../src/music/notes';
import { addInto, harmonicTone } from './synth';

const SR = 44100;
const N = 4096;

/** Synthesizes an open chord from its real voicing (one harmonic tone per sounding string). */
function synthChord(name: ChordName): Float32Array {
  const out = new Float32Array(N);
  const frets = CHORD_VOICINGS[name];
  const stringsLowToHigh: StringNumber[] = [6, 5, 4, 3, 2, 1];
  frets.forEach((fret, idx) => {
    if (fret === null) return;
    const midi = fretToMidi(stringsLowToHigh[idx], fret);
    addInto(out, harmonicTone(midiToFreq(midi), SR, N, { amp: 0.2, harmonics: 5, rolloff: 1 }));
  });
  return out;
}

describe('chroma + chords', () => {
  it.each(ALL_CHORDS.filter((c) => c !== 'F').map((c) => [c]))(
    'ranks %s as top-1 from its synthesized voicing',
    (name) => {
      const chroma = chromaFromSamples(synthChord(name as ChordName), SR);
      const ranking = rankChords(chroma);
      expect(ranking[0].chord).toBe(name);
    },
  );

  it('ranks the F barre chord first for its own voicing', () => {
    const chroma = chromaFromSamples(synthChord('F'), SR);
    expect(rankChords(chroma)[0].chord).toBe('F');
  });

  it('distinguishes E from Em (G# vs G)', () => {
    const e = rankChords(chromaFromSamples(synthChord('E'), SR));
    const em = rankChords(chromaFromSamples(synthChord('Em'), SR));
    expect(e[0].chord).toBe('E');
    expect(em[0].chord).toBe('Em');
    expect(e.find((s) => s.chord === 'E')!.score).toBeGreaterThan(
      e.find((s) => s.chord === 'Em')!.score,
    );
  });

  it('suggests the most similar other chord as trap (E -> Em, A -> Am)', () => {
    expect(mostSimilarChord('E')).toBe('Em');
    expect(mostSimilarChord('A')).toBe('Am');
    expect(mostSimilarChord('Em')).not.toBe('Em');
  });

  it('distinguishes A from Am (C# vs C)', () => {
    const a = rankChords(chromaFromSamples(synthChord('A'), SR));
    const am = rankChords(chromaFromSamples(synthChord('Am'), SR));
    expect(a[0].chord).toBe('A');
    expect(am[0].chord).toBe('Am');
  });
});

describe('chroma at 48 kHz with low notes between FFT bins', () => {
  // Real case (2026-12-02): an Em strum read as "A# B C" because B2 (123 Hz) sat between
  // the 117 Hz ("A#") and 129 Hz ("C") bins of a 4096-point FFT at 48 kHz.
  const SR48 = 48000;
  function strum(midis: number[]): Float32Array {
    const out = new Float32Array(N);
    for (const m of midis) addInto(out, harmonicTone(midiToFreq(m), SR48, N, { amp: 0.2, harmonics: 5, rolloff: 1 }));
    return out;
  }

  it('reads the open Em strum (E2 B2 E3 G3 B3 E4) as E G B, not A# B C', () => {
    const chroma = chromaFromSamples(strum([40, 47, 52, 55, 59, 64]), SR48);
    const top3 = [...chroma.keys()].sort((a, b) => chroma[b] - chroma[a]).slice(0, 3).sort((a, b) => a - b);
    expect(top3).toEqual([4, 7, 11]);
    expect(chroma[10]).toBeLessThan(0.2); // A#
    expect(chroma[0]).toBeLessThan(0.2); // C
    expect(rankChords(chroma)[0].chord).toBe('Em');
  });

  it.each(ALL_CHORDS.map((c) => [c]))('ranks %s first at 48 kHz', (name) => {
    const frets = CHORD_VOICINGS[name as ChordName];
    const strings: StringNumber[] = [6, 5, 4, 3, 2, 1];
    const midis = frets.flatMap((f, i) => (f === null ? [] : [fretToMidi(strings[i], f)]));
    expect(rankChords(chromaFromSamples(strum(midis), SR48))[0].chord).toBe(name);
  });
});
