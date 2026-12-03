/*
 * Score of one practice attempt, built from the per-event results of the live matcher.
 */
import type { AttemptRecord, EventResult, PracticeMode, ScoreBreakdown } from '../core/contracts';

const EARLY_LATE_MS = 40;
const TIMING_FULL_MS = 30;
const TIMING_ZERO_MS = 150;
const OFF_BEAT_MS = 60;

const round = (x: number): number => Math.round(x);

/** Full score for a finished attempt. */
export function computeScore(results: EventResult[], mode: PracticeMode): ScoreBreakdown {
  const total = results.length;
  const hitList = results.filter((r) => r.hit);
  const hits = hitList.length;
  const misses = total - hits;

  const notes = total > 0 ? (hits / total) * 100 : 0;

  const offsets = hitList.map((r) => r.offsetMs).filter((o): o is number => o !== null);
  const timing =
    mode === 'wait' || offsets.length === 0
      ? null
      : (offsets.reduce((sum, o) => {
          const penalty = Math.max(0, Math.abs(o) - TIMING_FULL_MS);
          const span = TIMING_ZERO_MS - TIMING_FULL_MS;
          return sum + Math.min(1, Math.max(0, 1 - penalty / span));
        }, 0) /
          offsets.length) *
        100;

  const cleans = hitList.map((r) => r.cleanliness).filter((c): c is number => c !== null);
  const clean = cleans.length === 0 ? 100 : (cleans.reduce((s, c) => s + c, 0) / cleans.length) * 100;

  const meanOffsetMs = offsets.length === 0 ? null : offsets.reduce((s, o) => s + o, 0) / offsets.length;

  const early = offsets.filter((o) => o < -EARLY_LATE_MS).length;
  const late = offsets.filter((o) => o > EARLY_LATE_MS).length;

  // An empty attempt (nothing practised) scores 0 rather than the 25 the formula would give.
  const raw =
    total === 0
      ? 0
      : timing === null
        ? 0.75 * notes + 0.25 * clean
        : 0.5 * notes + 0.3 * timing + 0.2 * clean;

  return {
    total: round(raw),
    notesPct: round(notes),
    timingPct: timing === null ? null : round(timing),
    cleanPct: round(clean),
    hits,
    misses,
    meanOffsetMs: meanOffsetMs === null ? null : round(meanOffsetMs),
    early,
    late,
  };
}

/** Per-bar counts for the attempt record. Offbeat = hit with |offset| > 60 ms. */
export function barStats(results: EventResult[]): AttemptRecord['bars'] {
  const byBar = new Map<number, { events: number; misses: number; offBeat: number }>();
  for (const r of results) {
    const b = byBar.get(r.masterBarIndex) ?? { events: 0, misses: 0, offBeat: 0 };
    b.events += 1;
    if (!r.hit) b.misses += 1;
    if (r.hit && r.offsetMs !== null && Math.abs(r.offsetMs) > OFF_BEAT_MS) b.offBeat += 1;
    byBar.set(r.masterBarIndex, b);
  }
  return [...byBar.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bar, v]) => ({ bar, events: v.events, misses: v.misses, offBeat: v.offBeat }));
}

/** Spanish grade label for a total score (0..100). */
export function gradeLabel(total: number): string {
  if (total >= 90) return 'Excelente';
  if (total >= 75) return 'Muy bien';
  if (total >= 60) return 'Bien';
  return 'Sigue practicando';
}
