import { describe, expect, it } from 'vitest';
import { barHeat, heatColor, worstSections, type BarHeat } from '../src/practice/heatmap';
import type { AttemptRecord } from '../src/core/contracts';

function attempt(date: number, bars: AttemptRecord['bars']): AttemptRecord {
  return {
    songId: 1,
    date,
    mode: 'play',
    fromBar: 1,
    toBar: 4,
    speed: 1,
    score: {
      total: 0,
      notesPct: 0,
      timingPct: null,
      cleanPct: 0,
      hits: 0,
      misses: 0,
      meanOffsetMs: null,
      early: 0,
      late: 0,
    },
    bars,
    recordingId: null,
  };
}

describe('barHeat', () => {
  it('computes (misses + 0.5 * offBeat) / events for a single attempt', () => {
    const heat = barHeat([attempt(1, [{ bar: 1, events: 10, misses: 2, offBeat: 2 }])]);
    const h = heat.get(1) as BarHeat;
    expect(h.rate).toBeCloseTo(0.3, 9);
    expect(h.events).toBe(10);
    expect(h.attempts).toBe(1);
  });

  it('ignores bars without events', () => {
    const heat = barHeat([attempt(1, [{ bar: 2, events: 0, misses: 0, offBeat: 0 }])]);
    expect(heat.has(2)).toBe(false);
  });

  it('weighs recent attempts more than old ones', () => {
    // Old attempt: every event missed. Recent attempt: perfect.
    const attempts = [
      attempt(1, [{ bar: 1, events: 10, misses: 10, offBeat: 0 }]),
      attempt(2, [{ bar: 1, events: 10, misses: 0, offBeat: 0 }]),
    ];
    const rate = barHeat(attempts, { halfLife: 5 }).get(1)!.rate;
    // Unweighted mean would be 0.5; the recent perfect attempt pulls it below that.
    expect(rate).toBeGreaterThan(0);
    expect(rate).toBeLessThan(0.5);
  });

  it('uses the attempts in date order, not array order', () => {
    const bad = attempt(1, [{ bar: 1, events: 10, misses: 10, offBeat: 0 }]);
    const good = attempt(2, [{ bar: 1, events: 10, misses: 0, offBeat: 0 }]);
    const a = barHeat([bad, good], { halfLife: 1 }).get(1)!.rate;
    const b = barHeat([good, bad], { halfLife: 1 }).get(1)!.rate;
    expect(a).toBeCloseTo(b, 12);
  });

  it('only uses the last lastN attempts', () => {
    const attempts = [
      attempt(1, [{ bar: 1, events: 10, misses: 10, offBeat: 0 }]),
      attempt(2, [{ bar: 1, events: 10, misses: 0, offBeat: 0 }]),
    ];
    const h = barHeat(attempts, { lastN: 1 }).get(1)!;
    expect(h.rate).toBe(0);
    expect(h.attempts).toBe(1);
    expect(h.events).toBe(10);
  });
});

describe('worstSections', () => {
  function heatOf(rates: Record<number, number>): Map<number, BarHeat> {
    const m = new Map<number, BarHeat>();
    for (const [bar, rate] of Object.entries(rates)) {
      m.set(Number(bar), { rate, events: 10, attempts: 1 });
    }
    return m;
  }

  it('groups consecutive hot bars and sorts sections by rate, hottest first', () => {
    const heat = heatOf({ 1: 0.1, 2: 0.3, 3: 0.3, 5: 0.5, 6: 0.5, 9: 0.25 });
    const sections = worstSections(heat, { minRate: 0.2, maxSections: 5 });
    expect(sections.map((s) => [s.fromBar, s.toBar])).toEqual([
      [5, 6],
      [2, 3],
      [9, 9],
    ]);
    expect(sections[0].rate).toBeCloseTo(0.5, 9);
    expect(sections[1].rate).toBeCloseTo(0.3, 9);
  });

  it('splits long runs into sections of at most maxLen bars', () => {
    const heat = heatOf({ 1: 0.3, 2: 0.3, 3: 0.3, 4: 0.3, 5: 0.3, 6: 0.3 });
    const sections = worstSections(heat, { maxLen: 4, maxSections: 5 });
    expect(sections.map((s) => [s.fromBar, s.toBar]).sort((a, b) => a[0] - b[0])).toEqual([
      [1, 4],
      [5, 6],
    ]);
  });

  it('keeps at most maxSections sections', () => {
    const heat = heatOf({ 1: 0.9, 3: 0.8, 5: 0.7, 7: 0.6 });
    const sections = worstSections(heat, { maxSections: 2 });
    expect(sections.map((s) => s.fromBar)).toEqual([1, 3]);
  });

  it('returns nothing when no bar reaches minRate', () => {
    expect(worstSections(heatOf({ 1: 0.1, 2: 0.19 }), { minRate: 0.2 })).toEqual([]);
  });
});

describe('heatColor', () => {
  it('is transparent below 0.05', () => {
    expect(heatColor(0)).toBe('rgba(0, 0, 0, 0)');
    expect(heatColor(0.04)).toBe('rgba(0, 0, 0, 0)');
  });

  it('is yellow just above 0.05, orange at 0.2 and red from 0.35', () => {
    expect(heatColor(0.05)).toBe('rgba(255, 221, 0, 0.35)');
    expect(heatColor(0.2)).toBe('rgba(255, 140, 0, 0.35)');
    expect(heatColor(0.35)).toBe('rgba(220, 38, 38, 0.35)');
    expect(heatColor(2)).toBe('rgba(220, 38, 38, 0.35)');
  });
});
