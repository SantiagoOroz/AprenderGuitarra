import type { Category } from './protocol';
import type { SelfLabel, Verdict } from './oracle';

/** One verification trial: what was asked, what the app said, what the audio really holds, and the audio itself. */
export interface DiagTrial {
  id?: number;
  sessionId: string;
  timestamp: string;
  category: Category;
  kind: 'chord' | 'note';
  expected: string;
  prev: string | null;
  /** Chord played on purpose in a trap trial. */
  played: string | null;
  string: number | null;
  fret: number | null;
  sampleRate: number;
  latencyMs: number;
  settings: { chordMargin: number; toleranceCents: number; clarityThreshold: number; gate: number };
  /** Index of the onset inside the audio clip (samples). */
  onsetIdx: number;
  /** The app never reported an onset: the player pressed "no reaccionó". */
  noOnset: boolean;
  /** Seconds between the primer strum and the strum analysed (transitions). */
  primerGapS: number | null;
  app: {
    ok: boolean;
    top1: string | null;
    /** Chords: top-5 cosine scores. */
    scores: { chord: string; score: number }[];
    /** Notes: detected MIDI, cents and the readings used. */
    detectedMidi: number | null;
    cents: number | null;
    readings: { t: number; freq: number; clarity: number }[];
    preRms: number[];
    windowRms: number[];
  };
  oracle: {
    good: boolean | null;
    /** Chords: peak/noise per string (low E first, null = not played). */
    ratios: (number | null)[];
    missingStrings: number[];
    uncertainStrings: number[];
    extraRatio: number | null;
    attackRatio: number | null;
    prevResidual: number | null;
    /** Notes. */
    peakFreq: number | null;
    cents: number | null;
    dominantMidi: number | null;
  };
  selfLabel: SelfLabel;
  verdict: Verdict;
  /** WAV (mono 16-bit) of the clip, onset -1.5 s to +2 s. */
  audio: Blob;
}
