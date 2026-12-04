import { describe, expect, it } from 'vitest';
import { SongClock } from '../src/ui/practice/songClock';

describe('SongClock', () => {
  it('ignores late reports (lower envelope)', () => {
    const c = new SongClock();
    // True mapping: song = perf - 1000. Reports arrive 0..25 ms late.
    const delays = [12, 3, 25, 0, 18, 7, 22, 1];
    delays.forEach((d, i) => c.report(i * 50, 1000 + i * 50 + d, 1, true));
    expect(c.songMsAt(2000)).toBeCloseTo(1000, 5);
  });

  it('scales with the speed and restarts after a jump back', () => {
    const c = new SongClock();
    c.report(0, 1000, 0.5, true);
    expect(c.songMsAt(1200)).toBeCloseTo(100, 5);
    c.report(5000, 2000, 0.5, true);
    c.report(0, 2100, 0.5, true); // loop wrap
    expect(c.songMsAt(2300)).toBeCloseTo(100, 5);
  });

  it('freezes when stopped', () => {
    const c = new SongClock();
    c.report(500, 1000, 1, true);
    c.report(800, 1300, 1, false);
    expect(c.running).toBe(false);
    expect(c.songMsAt(9999)).toBe(800);
  });
});
