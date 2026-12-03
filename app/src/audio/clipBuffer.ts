import type { ChunkEvent } from './mic';

/** Keeps the last `seconds` of raw microphone chunks so a clip around an onset can be cut out afterwards. */
export class ClipBuffer {
  private chunks: ChunkEvent[] = [];

  constructor(
    readonly sampleRate: number,
    private readonly seconds = 12,
  ) {}

  push(chunk: ChunkEvent): void {
    this.chunks.push({ samples: new Float32Array(chunk.samples), time: chunk.time });
    const newest = chunk.time + chunk.samples.length / this.sampleRate;
    while (this.chunks.length > 1 && this.chunks[0].time < newest - this.seconds) this.chunks.shift();
  }

  /**
   * Samples between two AudioContext times (clamped to what is buffered).
   * `start` is the real AudioContext time of the first returned sample.
   */
  extract(t0: number, t1: number): { samples: Float32Array; start: number } {
    const sr = this.sampleRate;
    const parts: Float32Array[] = [];
    let start = t0;
    let first = true;
    for (const c of this.chunks) {
      const cEnd = c.time + c.samples.length / sr;
      if (cEnd <= t0 || c.time >= t1) continue;
      const a = Math.max(0, Math.round((t0 - c.time) * sr));
      const b = Math.min(c.samples.length, Math.round((t1 - c.time) * sr));
      if (b <= a) continue;
      if (first) {
        start = c.time + a / sr;
        first = false;
      }
      parts.push(c.samples.subarray(a, b));
    }
    const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return { samples: out, start };
  }
}
