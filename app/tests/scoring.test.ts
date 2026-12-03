import { describe, expect, it } from 'vitest';
import type { EventResult } from '../src/core/contracts';
import { barStats, computeScore, gradeLabel } from '../src/practice/scoring';

const hit = (eventIndex: number, offsetMs: number | null, cleanliness: number | null = 1, masterBarIndex = 0): EventResult => ({
  eventIndex,
  masterBarIndex,
  hit: true,
  offsetMs,
  cleanliness,
});
const miss = (eventIndex: number, masterBarIndex = 0): EventResult => ({
  eventIndex,
  masterBarIndex,
  hit: false,
  offsetMs: null,
  cleanliness: null,
});

describe('computeScore (play)', () => {
  it('perfect attempt scores 100', () => {
    const s = computeScore([hit(0, 0), hit(1, 10), hit(2, -20)], 'play');
    expect(s).toEqual({
      total: 100,
      notesPct: 100,
      timingPct: 100,
      cleanPct: 100,
      hits: 3,
      misses: 0,
      meanOffsetMs: -3,
      early: 0,
      late: 0,
    });
  });

  it('counts misses, early and late hits', () => {
    const s = computeScore([hit(0, -50), hit(1, 60), miss(2), hit(3, 0)], 'play');
    expect(s.hits).toBe(3);
    expect(s.misses).toBe(1);
    expect(s.notesPct).toBe(75);
    expect(s.early).toBe(1);
    expect(s.late).toBe(1);
  });

  it('timing: full inside ±30 ms, linear fall to 0 at 150 ms', () => {
    // offsets 30 -> 1, 90 -> 0.5, 150 -> 0 ; mean = 0.5
    expect(computeScore([hit(0, 30)], 'play').timingPct).toBe(100);
    expect(computeScore([hit(0, 90)], 'play').timingPct).toBe(50);
    expect(computeScore([hit(0, 200)], 'play').timingPct).toBe(0);
  });

  it('weights total as 0.5 notes + 0.3 timing + 0.2 clean', () => {
    // notes 50, timing 0 (offset 200), clean 100 -> 25 + 0 + 20 = 45
    const s = computeScore([hit(0, 200), miss(1)], 'play');
    expect(s.total).toBe(45);
  });

  it('clean percentage uses the mean cleanliness of hits; 100 when none', () => {
    expect(computeScore([hit(0, 0, 0.5), hit(1, 0, 0.7)], 'play').cleanPct).toBe(60);
    expect(computeScore([miss(0)], 'play').cleanPct).toBe(100);
  });

  it('is 0 for an empty attempt', () => {
    expect(computeScore([], 'play')).toMatchObject({ total: 0, notesPct: 0, hits: 0, misses: 0, meanOffsetMs: null });
  });
});

describe('computeScore (wait)', () => {
  it('has no timing and uses 0.75 notes + 0.25 clean', () => {
    const s = computeScore([{ eventIndex: 0, masterBarIndex: 0, hit: true, offsetMs: null, cleanliness: 0.8, waitMs: 120 }, miss(1)], 'wait');
    expect(s.timingPct).toBeNull();
    expect(s.meanOffsetMs).toBeNull();
    expect(s.early).toBe(0);
    expect(s.late).toBe(0);
    // notes 50, clean 80 -> 37.5 + 20 = 57.5 -> 58
    expect(s.total).toBe(58);
  });
});

describe('barStats', () => {
  it('counts events, misses and off-beat hits per bar', () => {
    const stats = barStats([
      hit(0, 10, 1, 0),
      hit(1, 80, 1, 0),
      miss(2, 0),
      hit(3, -70, 1, 1),
      hit(4, 0, 1, 1),
    ]);
    expect(stats).toEqual([
      { bar: 0, events: 3, misses: 1, offBeat: 1 },
      { bar: 1, events: 2, misses: 0, offBeat: 1 },
    ]);
  });

  it('is empty for no results', () => {
    expect(barStats([])).toEqual([]);
  });
});

describe('gradeLabel', () => {
  it('maps totals to Spanish labels at the thresholds', () => {
    expect(gradeLabel(100)).toBe('Excelente');
    expect(gradeLabel(90)).toBe('Excelente');
    expect(gradeLabel(89)).toBe('Muy bien');
    expect(gradeLabel(75)).toBe('Muy bien');
    expect(gradeLabel(74)).toBe('Bien');
    expect(gradeLabel(60)).toBe('Bien');
    expect(gradeLabel(59)).toBe('Sigue practicando');
    expect(gradeLabel(0)).toBe('Sigue practicando');
  });
});
