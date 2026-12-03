import { Metronome } from '../../audio/metronome';

/*
 * One shared Metronome (and its AudioContext) for every trainer that clicks.
 * Created lazily: the first call must come from a user gesture (click).
 */

export interface MetronomeEngine {
  ctx: AudioContext;
  metro: Metronome;
}

let engine: MetronomeEngine | null = null;

export function getMetronomeEngine(): MetronomeEngine {
  if (engine === null) {
    const ctx = new AudioContext();
    engine = { ctx, metro: new Metronome(ctx) };
  }
  return engine;
}

/** Stops the shared metronome if it exists and is running. Does not create one. */
export function stopMetronome(): void {
  engine?.metro.stop();
}
