import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { buildRibbonModel, chordFingers, chordNameAt, lyricIndexAt, nextChordAfter, type ChordMark } from '../src/practice/ribbonModel';

const shape = (frets: (number | null)[]) =>
  frets.flatMap((f, i) => (f === null ? [] : [{ string: 6 - i, fret: f }]));
const fingers = (frets: (number | null)[]) => {
  const pos = shape(frets);
  const f = chordFingers(pos);
  return Object.fromEntries(pos.map((p, i) => [p.string, f[i]]));
};

describe('chordFingers', () => {
  it('numbers open chords from the lowest fret, bass first', () => {
    expect(fingers([null, 0, 2, 2, 2, 0])).toEqual({ 5: 0, 4: 1, 3: 2, 2: 3, 1: 0 }); // A
    expect(fingers([null, null, 0, 2, 3, 2])).toEqual({ 4: 0, 3: 1, 2: 3, 1: 2 }); // D
    expect(fingers([0, 2, 2, 1, 0, 0])).toEqual({ 6: 0, 5: 2, 4: 3, 3: 1, 2: 0, 1: 0 }); // E
    expect(fingers([null, 3, 2, 0, 1, 0])).toEqual({ 5: 3, 4: 2, 3: 0, 2: 1, 1: 0 }); // C
    expect(fingers([3, 2, 0, 0, 0, 3])).toEqual({ 6: 2, 5: 1, 4: 0, 3: 0, 2: 0, 1: 3 }); // G
  });

  it('barres the lowest fret when a shape needs it', () => {
    expect(fingers([1, 3, 3, 2, 1, 1])).toEqual({ 6: 1, 5: 3, 4: 4, 3: 2, 2: 1, 1: 1 }); // F
    expect(fingers([null, 2, 4, 4, 3, 2])).toEqual({ 5: 1, 4: 3, 3: 4, 2: 2, 1: 1 }); // Bm
    expect(fingers([null, null, 3, 2, 1, 1])).toEqual({ 4: 3, 3: 2, 2: 1, 1: 1 }); // small F
  });
});

describe('chord marks', () => {
  const marks: ChordMark[] = [
    { tick: 0, name: 'A' },
    { tick: 3840, name: 'D' },
    { tick: 7680, name: null },
    { tick: 11520, name: 'E' },
  ];
  it('finds the chord now and the next different one', () => {
    expect(chordNameAt(marks, 100)).toBe('A');
    expect(nextChordAfter(marks, 100)).toBe('D');
    expect(chordNameAt(marks, 8000)).toBeNull();
    expect(nextChordAfter(marks, 4000)).toBe('E');
    expect(nextChordAfter(marks, 12000)).toBeNull();
  });
});

describe('lyrics', () => {
  it('reads beat texts and ends them at a chord without words', async () => {
    const { parseCifra, cifraToAlphaTex } = await import('../src/library/cifra');
    const parsed = parseCifra('[Verso]\nC          G\nHoy te quiero decir\nAm\n', { title: 'T', artist: 'A' });
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(cifraToAlphaTex(parsed));
    const m = buildRibbonModel(score, 0, [], new Map());
    expect(m.lyrics.map((l) => l.text)).toEqual(['Hoy te', 'quiero decir', '']);
    expect(m.lyrics[2].tick).toBe(2 * 3840);
    expect(lyricIndexAt(m.lyrics, 3840 + 10)).toBe(1);
  });
});
