import { averageChroma } from '../dsp/chroma';
import type { PitchReading } from '../dsp/pitch';
import { centsOff, DEFAULT_A4, freqToMidi } from './notes';
import { ALL_CHORDS, rankChords, type ChordName, type ChordScore } from './chords';
import { median } from '../dsp/stats';

/*
 * Verification against an EXPECTED target (not free transcription).
 * We know what should be played, so we only ask: did the expected thing happen?
 */

const EPS = 1e-9;

export interface VerifyNoteOptions {
  toleranceCents?: number;
  allowOctave?: boolean;
  /** Consecutive readings within tolerance needed to accept. */
  consecutive?: number;
  a4?: number;
}

export interface VerifyNoteResult {
  ok: boolean;
  /** MIDI of the median detected pitch (null when nothing was detected). */
  detectedMidi: number | null;
  /** Signed deviation (cents) of the median detected pitch from the expected note. */
  cents: number | null;
}

/** Wraps a cents value into [-600, 600). */
function wrapOctave(cents: number): number {
  return ((((cents + 600) % 1200) + 1200) % 1200) - 600;
}

/**
 * Accepts if `consecutive` (default 3) adjacent readings all lie within the tolerance of
 * the expected note. `null` readings (silence / unclear) break a run.
 */
export function verifyNote(
  expectedMidi: number,
  readings: ReadonlyArray<Pick<PitchReading, 'freq'> | null>,
  options: VerifyNoteOptions = {},
): VerifyNoteResult {
  const tol = options.toleranceCents ?? 40;
  const allowOctave = options.allowOctave ?? false;
  const need = options.consecutive ?? 3;
  const a4 = options.a4 ?? DEFAULT_A4;

  const deviation = (freq: number): number => {
    const c = centsOff(freq, expectedMidi, a4);
    return allowOctave ? wrapOctave(c) : c;
  };
  const within = (r: Pick<PitchReading, 'freq'> | null): boolean =>
    r !== null && Math.abs(deviation(r.freq)) <= tol + EPS;

  let run = 0;
  let okEnd = -1;
  for (let i = 0; i < readings.length; i++) {
    if (within(readings[i])) {
      run++;
      if (run >= need) {
        okEnd = i;
        break;
      }
    } else {
      run = 0;
    }
  }

  const ok = okEnd >= 0;
  const sample = ok
    ? readings.slice(okEnd - need + 1, okEnd + 1)
    : readings.filter((r): r is Pick<PitchReading, 'freq'> => r !== null);
  const valid = sample.filter((r): r is Pick<PitchReading, 'freq'> => r !== null);
  if (valid.length === 0) return { ok: false, detectedMidi: null, cents: null };

  const medFreq = median(valid.map((r) => r.freq));
  return {
    ok,
    detectedMidi: Math.round(freqToMidi(medFreq, a4)),
    cents: deviation(medFreq),
  };
}

export interface VerifyChordOptions {
  /** Accept if the expected chord is within this cosine distance of the top candidate. */
  margin?: number;
}

export interface VerifyChordResult {
  ok: boolean;
  /** 1-based rank of the expected chord (0 when there was no chroma data). */
  rank: number;
  /** Full ranking, best first. */
  scores: ChordScore[];
}

/**
 * Averages the chroma frames (taken 150-400 ms after the onset by the caller) and checks
 * whether the expected chord is top-1 or within `margin` of the top-1 score.
 */
export function verifyChord(
  expected: ChordName,
  chromaFrames: readonly ArrayLike<number>[],
  options: VerifyChordOptions = {},
): VerifyChordResult {
  const margin = options.margin ?? 0.05;
  if (chromaFrames.length === 0) return { ok: false, rank: 0, scores: [] };

  const scores = rankChords(averageChroma(chromaFrames), ALL_CHORDS);
  const idx = scores.findIndex((s) => s.chord === expected);
  const rank = idx + 1;
  const topScore = scores[0].score;
  const expectedScore = scores[idx].score;
  const ok = rank === 1 || topScore - expectedScore <= margin + EPS;
  return { ok, rank, scores };
}
