/** Synthetic signal helpers for tests (no microphone involved). */

/** Deterministic pseudo-random generator in [-1, 1). */
export function makeRng(seed = 12345): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

export function sine(freq: number, sampleRate: number, n: number, amp = 0.5): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / sampleRate);
  return out;
}

/**
 * Harmonic tone: partials 1..harmonics with amplitude amp / h^rolloff, optionally with an
 * exponential decay (time constant tau seconds). `startSample` lets callers place it.
 */
export function harmonicTone(
  freq: number,
  sampleRate: number,
  n: number,
  opts: { amp?: number; harmonics?: number; rolloff?: number; tau?: number } = {},
): Float32Array {
  const { amp = 0.5, harmonics = 5, rolloff = 1, tau } = opts;
  const out = new Float32Array(n);
  for (let h = 1; h <= harmonics; h++) {
    const a = amp / h ** rolloff;
    const w = (2 * Math.PI * freq * h) / sampleRate;
    for (let i = 0; i < n; i++) {
      const env = tau === undefined ? 1 : Math.exp(-i / sampleRate / tau);
      out[i] += a * env * Math.sin(w * i);
    }
  }
  return out;
}

export function addInto(dst: Float32Array, src: Float32Array, offset = 0): void {
  for (let i = 0; i < src.length && offset + i < dst.length; i++) dst[offset + i] += src[i];
}
