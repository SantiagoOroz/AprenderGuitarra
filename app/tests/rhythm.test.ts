import { describe, expect, it } from 'vitest';
import { RHYTHM_PATTERNS, patternOnsetsMs, scoreRhythm } from '../src/practice/rhythm';

describe('patternOnsetsMs', () => {
  it('negras at 60 BPM, one bar', () => {
    const negras = RHYTHM_PATTERNS.find((p) => p.id === 'negras')!;
    expect(patternOnsetsMs(negras, 60, 1)).toEqual([0, 1000, 2000, 3000]);
  });

  it('repeats the pattern for each bar', () => {
    expect(patternOnsetsMs([0, 1, 2, 3], 120, 2)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000, 3500]);
  });

  it('accepts a plain list of positions', () => {
    expect(patternOnsetsMs([0, 0.5], 60, 1)).toEqual([0, 500]);
  });

  it('every built-in pattern is ascending and inside one bar', () => {
    for (const p of RHYTHM_PATTERNS) {
      expect(p.onsets.length).toBeGreaterThan(0);
      for (let i = 0; i < p.onsets.length; i++) {
        expect(p.onsets[i]).toBeGreaterThanOrEqual(0);
        expect(p.onsets[i]).toBeLessThan(4);
        if (i > 0) expect(p.onsets[i]).toBeGreaterThan(p.onsets[i - 1]);
      }
    }
  });
});

describe('scoreRhythm', () => {
  it('perfect play with small offsets gives all hits', () => {
    const s = scoreRhythm([0, 1000, 2000], [5, 1003, 1998]);
    expect(s.hits).toBe(3);
    expect(s.misses).toBe(0);
    expect(s.extras).toBe(0);
    expect(s.offsets).toEqual([5, 3, -2]);
    expect(s.meanOffsetMs).toBeCloseTo(2, 9);
  });

  it('counts misses and extras', () => {
    const s = scoreRhythm([0, 1000, 2000], [10, 2010, 5000]);
    expect(s.hits).toBe(2);
    expect(s.misses).toBe(1);
    expect(s.extras).toBe(1);
    expect(s.offsets).toEqual([10, null, 10]);
    expect(s.meanOffsetMs).toBe(10);
  });

  it('respects the window', () => {
    const miss = scoreRhythm([0], [200], 150);
    expect(miss.hits).toBe(0);
    expect(miss.misses).toBe(1);
    expect(miss.extras).toBe(1);
    expect(miss.meanOffsetMs).toBe(0);

    const hit = scoreRhythm([0], [200], 250);
    expect(hit.hits).toBe(1);
    expect(hit.offsets).toEqual([200]);
  });

  it('does not match one played onset to two expected ones', () => {
    const s = scoreRhythm([0, 100], [50]);
    expect(s.hits).toBe(1);
    expect(s.misses).toBe(1);
    expect(s.extras).toBe(0);
  });

  it('reports negative mean offset for early play', () => {
    const s = scoreRhythm([1000, 2000], [900, 1880]);
    expect(s.meanOffsetMs).toBeCloseTo(-110, 9);
  });
});
