import type { AttemptRecord } from '../core/contracts';

export interface BarHeatOptions {
  /** Only the last N attempts (by date) are used. Default 15. */
  lastN?: number;
  /** Attempts after which an attempt's weight halves. Default 5. */
  halfLife?: number;
}

export interface BarHeat {
  /** Weighted error rate: (misses + 0.5 * offBeat) / events, 0..1 (can exceed 1 if offBeat is large). */
  rate: number;
  /** Total events of this bar over the attempts used (unweighted). */
  events: number;
  /** Number of attempts used in which the bar had at least one event. */
  attempts: number;
}

export interface HeatSection {
  fromBar: number;
  toBar: number;
  /** Mean bar rate of the section. */
  rate: number;
}

export interface WorstSectionsOptions {
  maxSections?: number;
  minRate?: number;
  maxLen?: number;
}

/** Weight of the mistake in an off-beat event relative to a full miss. */
const OFF_BEAT_WEIGHT = 0.5;

/**
 * Per master bar, the weighted error rate over the most recent attempts. Recent attempts weigh
 * more: the weight of an attempt halves every `halfLife` attempts.
 */
export function barHeat(
  attempts: AttemptRecord[],
  opts: BarHeatOptions = {},
): Map<number, BarHeat> {
  const lastN = opts.lastN ?? 15;
  const halfLife = Math.max(1e-9, opts.halfLife ?? 5);

  const ordered = [...attempts].sort((a, b) => a.date - b.date);
  const used = lastN > 0 ? ordered.slice(-lastN) : [];

  const acc = new Map<number, { num: number; den: number; events: number; attempts: number }>();
  used.forEach((attempt, index) => {
    const age = used.length - 1 - index; // 0 = most recent
    const weight = Math.pow(0.5, age / halfLife);
    for (const b of attempt.bars) {
      if (b.events <= 0) continue;
      let entry = acc.get(b.bar);
      if (!entry) {
        entry = { num: 0, den: 0, events: 0, attempts: 0 };
        acc.set(b.bar, entry);
      }
      entry.num += weight * (b.misses + OFF_BEAT_WEIGHT * b.offBeat);
      entry.den += weight * b.events;
      entry.events += b.events;
      entry.attempts += 1;
    }
  });

  const result = new Map<number, BarHeat>();
  for (const [bar, entry] of acc) {
    if (entry.den <= 0) continue;
    result.set(bar, { rate: entry.num / entry.den, events: entry.events, attempts: entry.attempts });
  }
  return result;
}

/**
 * Groups consecutive bars whose rate is at least `minRate` into sections of at most `maxLen`
 * bars. Returns the hottest sections first, at most `maxSections` of them.
 */
export function worstSections(
  heat: Map<number, BarHeat>,
  opts: WorstSectionsOptions = {},
): HeatSection[] {
  const maxSections = opts.maxSections ?? 3;
  const minRate = opts.minRate ?? 0.2;
  const maxLen = Math.max(1, opts.maxLen ?? 4);

  const hot = [...heat.entries()]
    .filter(([, h]) => h.rate >= minRate)
    .map(([bar, h]) => ({ bar, rate: h.rate }))
    .sort((a, b) => a.bar - b.bar);

  // Split into runs of consecutive bars first, then into chunks of at most maxLen bars.
  const runs: { bar: number; rate: number }[][] = [];
  for (const item of hot) {
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    if (run && last && item.bar === last.bar + 1) run.push(item);
    else runs.push([item]);
  }

  const sections: HeatSection[] = [];
  for (const run of runs) {
    for (let start = 0; start < run.length; start += maxLen) {
      const chunk = run.slice(start, start + maxLen);
      const rate = chunk.reduce((sum, c) => sum + c.rate, 0) / chunk.length;
      sections.push({ fromBar: chunk[0].bar, toBar: chunk[chunk.length - 1].bar, rate });
    }
  }

  return sections.sort((a, b) => b.rate - a.rate).slice(0, Math.max(0, maxSections));
}

/**
 * Background color for a bar's heat. Transparent below 0.05, then yellow -> orange -> red
 * with a fixed alpha of 0.35 so the score stays readable underneath.
 */
export function heatColor(rate: number): string {
  if (!(rate >= 0.05)) return 'rgba(0, 0, 0, 0)';
  const alpha = 0.35;
  // t: 0 at rate 0.05 (yellow), 0.5 at 0.2 (orange), 1 at 0.35 and above (red).
  const t = Math.min(1, (rate - 0.05) / 0.3);
  const yellow = [255, 221, 0];
  const orange = [255, 140, 0];
  const red = [220, 38, 38];
  const [from, to, u] = t < 0.5 ? [yellow, orange, t / 0.5] : [orange, red, (t - 0.5) / 0.5];
  const [r, g, b] = from.map((c, i) => Math.round(c + (to[i] - c) * u));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
