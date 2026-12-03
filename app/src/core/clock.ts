/**
 * Converts AudioContext time (s) to performance.now() ms, so events from different
 * AudioContexts (microphone, playback, alphaTab) can be compared on one axis.
 * Uses getOutputTimestamp() when available; falls back to a sampled offset.
 */
export function ctxToPerfMs(ctx: BaseAudioContext, ctxTimeS: number): number {
  const ac = ctx as AudioContext;
  if (typeof ac.getOutputTimestamp === 'function') {
    const ts = ac.getOutputTimestamp();
    if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
      return ts.performanceTime + (ctxTimeS - ts.contextTime) * 1000;
    }
  }
  return performance.now() + (ctxTimeS - ctx.currentTime) * 1000;
}

/** Inverse of ctxToPerfMs. */
export function perfMsToCtx(ctx: BaseAudioContext, perfMs: number): number {
  return ctx.currentTime + (perfMs - ctxToPerfMs(ctx, ctx.currentTime)) / 1000;
}
