/** Small statistics helpers shared by detectors and the UI. */

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Linear-interpolated quantile, q in [0, 1]. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** P(X <= k) for X ~ Binomial(n, p). */
function binomCdf(k: number, n: number, p: number): number {
  if (p <= 0) return 1;
  if (p >= 1) return k >= n ? 1 : 0;
  let term = Math.pow(1 - p, n);
  let sum = term;
  for (let i = 1; i <= k; i++) {
    term *= ((n - i + 1) / i) * (p / (1 - p));
    sum += term;
  }
  return Math.min(1, sum);
}

/**
 * One-sided Clopper-Pearson upper bound for the true error rate after `errors` errors in `n`
 * trials: the rate that would produce this few errors only (1 - confidence) of the time.
 */
export function clopperPearsonUpper(errors: number, n: number, confidence = 0.95): number {
  if (n <= 0) return 1;
  if (errors >= n) return 1;
  let lo = errors / n;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (binomCdf(errors, n, mid) > 1 - confidence) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Smallest total n (>= current n) so that, with the current errors, the upper bound is <= maxRate; null if more errors make it hopeless. */
export function trialsStillNeeded(errors: number, n: number, maxRate: number, confidence = 0.95): number | null {
  for (let m = n; m <= n + 400; m++) {
    if (clopperPearsonUpper(errors, m, confidence) <= maxRate) return m - n;
  }
  return null;
}
