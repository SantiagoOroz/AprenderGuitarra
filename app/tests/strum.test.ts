import { describe, expect, it } from 'vitest';
import { isRealStrum } from '../src/music/strum';

describe('isRealStrum', () => {
  it('rejects an empty window', () => {
    expect(isRealStrum([], [0.01], 0.001)).toEqual({ ok: false, reason: 'empty' });
  });

  it('rejects a window whose level is below gate * minGateFactor as quiet', () => {
    // level 0.003 < 0.001 * 4
    expect(isRealStrum([0.003, 0.003, 0.003], [0.001], 0.001)).toEqual({ ok: false, reason: 'quiet' });
  });

  it('rejects a window with no rise over the pre-onset level as no-attack', () => {
    // level 0.1, pre 0.09 -> 0.1 < 0.09 * 1.5
    expect(isRealStrum([0.1, 0.1, 0.1], [0.08, 0.09, 0.1], 0.001)).toEqual({
      ok: false,
      reason: 'no-attack',
    });
  });

  it('accepts a clear attack', () => {
    expect(isRealStrum([0.5, 0.4, 0.3], [0.01, 0.01], 0.001)).toEqual({ ok: true, reason: 'ok' });
  });

  it('skips the attack check when there are no pre-onset frames', () => {
    expect(isRealStrum([0.5], [], 0.001)).toEqual({ ok: true, reason: 'ok' });
  });

  it('treats an all-zero pre-onset level as no reference (pre = 0)', () => {
    expect(isRealStrum([0.5], [0, 0], 0.001)).toEqual({ ok: true, reason: 'ok' });
  });

  it('uses the median of the window, so one loud frame does not pass a quiet window', () => {
    expect(isRealStrum([0.0001, 0.0001, 0.9], [], 0.001).reason).toBe('quiet');
  });

  it('honours a custom minGateFactor', () => {
    // level 0.003 passes with factor 2 (0.003 >= 0.002) but fails with the default 4
    expect(isRealStrum([0.003], [], 0.001, { minGateFactor: 2 }).ok).toBe(true);
    expect(isRealStrum([0.003], [], 0.001).reason).toBe('quiet');
  });

  it('honours a custom minRiseFactor', () => {
    // level 0.1 vs pre 0.05: passes at 1.5 (0.1 >= 0.075), fails at 3 (0.1 < 0.15)
    expect(isRealStrum([0.1], [0.05], 0.001).ok).toBe(true);
    expect(isRealStrum([0.1], [0.05], 0.001, { minRiseFactor: 3 }).reason).toBe('no-attack');
  });
});
