import { describe, expect, it } from 'vitest';
import { SpeedTrainer } from '../src/practice/speedTrainer';
import type { ScoreBreakdown } from '../src/core/contracts';

function breakdown(notesPct: number, timingPct: number | null = 90): ScoreBreakdown {
  return {
    total: notesPct,
    notesPct,
    timingPct,
    cleanPct: 100,
    hits: 0,
    misses: 0,
    meanOffsetMs: null,
    early: 0,
    late: 0,
  };
}

const PASS = breakdown(100, 90);
const FAIL = breakdown(50, 90);

describe('SpeedTrainer', () => {
  it('starts at startPct', () => {
    const t = new SpeedTrainer();
    expect(t.speed).toBeCloseTo(0.6, 9);
    expect(t.finished).toBe(false);
    expect(t.history).toEqual([]);
  });

  it('steps up by stepPct after a passing attempt', () => {
    const t = new SpeedTrainer();
    const r = t.report(PASS);
    expect(r.passed).toBe(true);
    expect(r.newSpeed).toBeCloseTo(0.65, 9);
    expect(r.finished).toBe(false);
    expect(r.message).toBe('¡Limpio! Subo a 65 %');
    expect(t.speed).toBeCloseTo(0.65, 9);
  });

  it('stays put on a failed attempt and says to repeat', () => {
    const t = new SpeedTrainer();
    const r = t.report(FAIL);
    expect(r.passed).toBe(false);
    expect(r.newSpeed).toBeCloseTo(0.6, 9);
    expect(r.message).toBe('Casi: repite a 60 %');
  });

  it('fails when timing is below passTimingPct, but ignores timing when it is not measured', () => {
    const t = new SpeedTrainer();
    expect(t.report(breakdown(100, 60)).passed).toBe(false);
    expect(t.report(breakdown(100, null)).passed).toBe(true);
  });

  it('fails when the notes percentage is below passNotesPct', () => {
    const t = new SpeedTrainer({ passNotesPct: 95 });
    expect(t.report(breakdown(94.9, 100)).passed).toBe(false);
    expect(t.report(breakdown(95, 100)).passed).toBe(true);
  });

  it('steps down one step after failsToStepDown consecutive fails above the start', () => {
    const t = new SpeedTrainer({ failsToStepDown: 3 });
    t.report(PASS); // 65
    t.report(PASS); // 70
    expect(t.speed).toBeCloseTo(0.7, 9);
    t.report(FAIL);
    t.report(FAIL);
    expect(t.speed).toBeCloseTo(0.7, 9);
    const r = t.report(FAIL);
    expect(r.newSpeed).toBeCloseTo(0.65, 9);
    expect(r.message).toBe('Bajo a 65 % para consolidar');
  });

  it('resets the fail counter after a pass', () => {
    const t = new SpeedTrainer({ failsToStepDown: 3 });
    t.report(PASS); // 65
    t.report(FAIL);
    t.report(FAIL);
    t.report(PASS); // 70, counter reset
    t.report(FAIL);
    t.report(FAIL);
    expect(t.speed).toBeCloseTo(0.7, 9);
  });

  it('never steps below startPct', () => {
    const t = new SpeedTrainer({ startPct: 60, failsToStepDown: 2 });
    for (let i = 0; i < 10; i++) t.report(FAIL);
    expect(t.speed).toBeCloseTo(0.6, 9);
  });

  it('caps at targetPct and finishes only when a pass happens at the target', () => {
    const t = new SpeedTrainer({ startPct: 90, targetPct: 100, stepPct: 5 });
    const first = t.report(PASS);
    expect(t.speed).toBeCloseTo(0.95, 9);
    expect(first.finished).toBe(false);

    const reachTarget = t.report(PASS);
    expect(t.speed).toBeCloseTo(1, 9);
    expect(reachTarget.finished).toBe(false);
    expect(reachTarget.message).toBe('¡Limpio! Subo a 100 %');

    const done = t.report(PASS);
    expect(done.finished).toBe(true);
    expect(done.newSpeed).toBeCloseTo(1, 9);
    expect(done.message).toBe('¡Objetivo cumplido al 100 %!');
    expect(t.finished).toBe(true);
  });

  it('records every attempt in history with the speed it was played at', () => {
    const t = new SpeedTrainer();
    t.report(PASS);
    t.report(FAIL);
    expect(t.history.length).toBe(2);
    expect(t.history[0].speed).toBeCloseTo(0.6, 9);
    expect(t.history[0].passed).toBe(true);
    expect(t.history[1].speed).toBeCloseTo(0.65, 9);
    expect(t.history[1].passed).toBe(false);
  });
});
