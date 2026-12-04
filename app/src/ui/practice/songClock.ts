/**
 * Smooth song clock for the play screen and the metronome.
 *
 * The player reports its position in bursts (audio callbacks relayed between threads), so
 * each report arrives a little late and by a varying amount. Taking the report at face value
 * makes the picture and the clicks jitter by tens of ms. The playback itself advances at a
 * steady rate, so the true mapping is a line: song ms = (perf ms - origin) * rate. Every
 * report gives an upper bound of the origin (it can only be late, never early), so the
 * best estimate is the smallest one seen recently: the lower envelope.
 *
 * A report that disagrees by more than JUMP_MS (seek, loop wrap, stall) restarts the estimate.
 */

/** Reports older than this are forgotten (lets the estimate follow a slow drift or a stall). */
const WINDOW_MS = 2500;
/** A report later than the estimate by more than this is a jump (seek, loop, stall). */
const JUMP_MS = 120;

export class SongClock {
  private samples: { perf: number; origin: number }[] = [];
  private origin: number | null = null;
  private rate = 1;
  private frozenMs = 0;

  /** True while the clock is running (it has a position report since play started). */
  get running(): boolean {
    return this.origin !== null;
  }

  /**
   * A position report: `songMs` (song ms at 100 % speed) as known at `perfMs`
   * (performance.now()), with playback at `rate`. `playing` false freezes the clock there.
   */
  report(songMs: number, perfMs: number, rate: number, playing: boolean): void {
    if (!playing || !(rate > 0)) {
      this.stop(songMs);
      return;
    }
    const origin = perfMs - songMs / rate;
    if (this.origin === null || Math.abs(rate - this.rate) > 1e-6 || origin - this.origin > JUMP_MS) {
      this.samples = [];
    }
    this.rate = rate;
    this.samples.push({ perf: perfMs, origin });
    while (this.samples.length > 1 && this.samples[0].perf < perfMs - WINDOW_MS) this.samples.shift();
    let best = Infinity;
    for (const s of this.samples) best = Math.min(best, s.origin);
    this.origin = best;
  }

  /** Stops the clock at `songMs` (pause, stop, seek while stopped). */
  stop(songMs: number): void {
    this.samples = [];
    this.origin = null;
    this.frozenMs = songMs;
  }

  /** Song ms at `perfMs`. */
  songMsAt(perfMs: number): number {
    if (this.origin === null) return this.frozenMs;
    return (perfMs - this.origin) * this.rate;
  }
}
