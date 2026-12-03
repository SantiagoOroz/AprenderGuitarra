import { median } from '../dsp/stats';

export interface StrumCheckOptions {
  /** Window level must reach this multiple of the gate (noise floor based). */
  minGateFactor?: number;
  /** Window level must exceed the pre-onset level by this factor (a real attack). */
  minRiseFactor?: number;
}

export type StrumReason = 'ok' | 'quiet' | 'no-attack' | 'empty';

/**
 * Decides whether an onset is a real strum rather than background noise or a
 * lingering chord.
 *
 * @param windowRms RMS of the frames in the analysis window.
 * @param preRms RMS of the frames just before the onset (may be empty).
 * @param gate Current RMS gate (noise floor based).
 */
export function isRealStrum(
  windowRms: readonly number[],
  preRms: readonly number[],
  gate: number,
  options: StrumCheckOptions = {},
): { ok: boolean; reason: StrumReason } {
  const minGateFactor = options.minGateFactor ?? 4;
  const minRiseFactor = options.minRiseFactor ?? 1.5;

  if (windowRms.length === 0) return { ok: false, reason: 'empty' };

  const level = median(windowRms);
  if (level < gate * minGateFactor) return { ok: false, reason: 'quiet' };

  const pre = preRms.length > 0 ? median(preRms) : 0;
  if (preRms.length > 0 && level < pre * minRiseFactor) {
    return { ok: false, reason: 'no-attack' };
  }

  return { ok: true, reason: 'ok' };
}
