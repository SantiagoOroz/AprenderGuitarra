import type { AppContext } from '../shared';
import type { MicCapture } from '../../audio/mic';

/** What a trainer returns from its mount function. */
export interface TrainerHandle {
  /** Stops anything the trainer is running (metronome, microphone sessions, timers). */
  stop(): void;
}

/** Returns the running microphone, starting it if needed. Null when it cannot be started. */
export async function requireMic(app: AppContext): Promise<MicCapture | null> {
  try {
    return app.currentMic() ?? (await app.startMic());
  } catch {
    return null;
  }
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** "1:05" style text for a number of seconds. */
export function formatSeconds(totalS: number): string {
  const s = Math.max(0, Math.ceil(totalS));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
