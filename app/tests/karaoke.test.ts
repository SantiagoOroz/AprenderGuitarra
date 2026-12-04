import { describe, expect, it } from 'vitest';
import { phraseFromWords, phraseIndexAt, phrasesFromMarks, syllableFill, syllables } from '../src/practice/karaoke';

describe('karaoke', () => {
  it('splits Spanish words into syllables', () => {
    expect(syllables('fuego')).toEqual(['fue', 'go']);
    expect(syllables('mintiendo')).toEqual(['min', 'tien', 'do']);
    expect(syllables('serio')).toEqual(['se', 'rio']);
    expect(syllables('matafuegos')).toEqual(['ma', 'ta', 'fue', 'gos']);
    expect(syllables('piano')).toEqual(['pia', 'no']);
    expect(syllables('perdonennos')).toEqual(['per', 'do', 'nen', 'nos']);
    expect(syllables('Estamos')).toEqual(['Es', 'ta', 'mos']);
    expect(syllables('en')).toEqual(['en']);
    expect(syllables('prende')).toEqual(['pren', 'de']);
    expect(syllables('incendio')).toEqual(['in', 'cen', 'dio']);
  });
  it('times every syllable inside its word and keeps the spaces', () => {
    const p = phraseFromWords('Esta vez', [{ start: 0, end: 1 }, { start: 1.5, end: 2 }], 960);
    expect(p.syl.map((s) => s.text).join('')).toBe('Esta vez');
    expect(p.start).toBe(0);
    expect(p.end).toBe(1920);
    for (let i = 1; i < p.syl.length; i++) expect(p.syl[i].t0).toBeGreaterThanOrEqual(p.syl[i - 1].t0);
  });
  it('fills a syllable linearly', () => {
    const s = { text: 'a', t0: 100, t1: 200 };
    expect(syllableFill(s, 50)).toBe(0);
    expect(syllableFill(s, 150)).toBe(0.5);
    expect(syllableFill(s, 250)).toBe(1);
  });
  it('builds phrases from chord-sheet marks and picks the one to show', () => {
    const ph = phrasesFromMarks([{ tick: 0, text: 'uno dos' }, { tick: 3840, text: '' }, { tick: 7680, text: 'tres' }], 11520, 960);
    expect(ph).toHaveLength(2);
    expect(phraseIndexAt(ph, -100, 1920)).toBe(0); // the first one is shown before it starts
    expect(phraseIndexAt(ph, 3000, 1920)).toBe(0);
    expect(phraseIndexAt(ph, 5800, 1920)).toBe(1); // the next one comes up a little before it starts
  });
});

import { timedLyrics } from '../src/library/builtin/lyricTiming';
describe('Fuego timing', () => {
  it('is ordered in time and has no overlapping syllables', () => {
    const ph = timedLyrics('intoxicados/fuego')!;
    expect(ph.length).toBeGreaterThan(50);
    let last = -1;
    for (const p of ph) {
      for (const s of p.syl) {
        expect(s.t0).toBeGreaterThanOrEqual(last);
        expect(s.t1).toBeGreaterThanOrEqual(s.t0);
        last = s.t1;
      }
    }
    expect(timedLyrics('otra/cosa')).toBeNull();
  });
});
