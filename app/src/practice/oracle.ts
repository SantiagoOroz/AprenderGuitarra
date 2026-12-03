/**
 * Independent check of what a recorded clip really contains. The app's live detector works on
 * short frames and chroma; this works on one long FFT per string, so it fails in different ways.
 * It decides whether a wrong verdict was the app's fault or the player's.
 */
import { getSpectrumAnalyzer } from '../dsp/fft';
import { chromaFromSamples, averageChroma } from '../dsp/chroma';
import { CHORD_TEMPLATES, CHORD_VOICINGS, cosineSimilarity, type ChordName } from '../music/chords';
import { midiToFreq, OPEN_STRING_MIDI, pitchClass, type StringNumber } from '../music/notes';
import { median } from '../dsp/stats';

const LONG_FFT = 32768;
/** Peak/noise ratio at or above this counts as "the string sounds"; at or below LOW as "silent". */
export const PRESENT_RATIO = 12;
export const ABSENT_RATIO = 4;
/** Same, relative to the median string of the chord. */
export const PRESENT_REL = 0.05;
export const ABSENT_REL = 0.01;
/** Share of chroma energy outside the chord's notes above which something else was played. */
export const EXTRA_LIMIT = 0.3;
const STRINGS: readonly StringNumber[] = [6, 5, 4, 3, 2, 1];

interface Spec {
  mags: Float32Array;
  binHz: number;
  noise: number;
}

/** Long spectrum of the clip starting 0.15 s after the onset (skips the pick noise). */
function longSpectrum(clip: Float32Array, sr: number, onsetIdx: number): Spec | null {
  const start = onsetIdx + Math.round(0.15 * sr);
  if (start + LONG_FFT > clip.length) return null;
  const mags = getSpectrumAnalyzer(LONG_FFT).magnitudes(clip.subarray(start, start + LONG_FFT));
  const binHz = sr / LONG_FFT;
  const band: number[] = [];
  for (let k = Math.floor(70 / binHz); k <= Math.ceil(2000 / binHz); k++) band.push(mags[k]);
  return { mags, binHz, noise: Math.max(median(band), 1e-9) };
}

/** Largest magnitude within +-`cents` of `freq`, with its frequency. */
function peakNear(s: Spec, freq: number, cents = 30): { mag: number; freq: number } {
  const lo = Math.max(1, Math.floor((freq * 2 ** (-cents / 1200)) / s.binHz));
  const hi = Math.min(s.mags.length - 2, Math.ceil((freq * 2 ** (cents / 1200)) / s.binHz));
  let best = lo;
  for (let k = lo; k <= hi; k++) if (s.mags[k] > s.mags[best]) best = k;
  const a = s.mags[best - 1];
  const b = s.mags[best];
  const c = s.mags[best + 1];
  const d = a - 2 * b + c;
  const shift = d === 0 ? 0 : (0.5 * (a - c)) / d;
  return { mag: b, freq: (best + Math.max(-0.5, Math.min(0.5, shift))) * s.binHz };
}

/**
 * Peak/noise ratio of a note with fundamental `f0`. Only the fundamental counts, except for the
 * lowest notes (< 120 Hz), which small microphones barely pick up: there the 2nd and 3rd
 * harmonics together are accepted too. (Upper harmonics of other strings land on high notes,
 * so they cannot prove a string sounds.)
 */
function presenceRatio(s: Spec, f0: number): number {
  const r = (h: number): number => peakNear(s, f0 * h).mag / s.noise;
  return f0 < 120 ? Math.max(r(1), Math.min(r(2), r(3))) : r(1);
}

export interface ChordOracle {
  /** Per string (low E first): ratio, or null when the string is not part of the chord. */
  ratios: (number | null)[];
  /** Strings (6..1) that should sound but do not. */
  missing: StringNumber[];
  /** Strings (6..1) in the grey zone: neither clearly present nor clearly silent. */
  uncertain: StringNumber[];
  /** Share of chroma energy outside the chord's pitch classes. */
  extraRatio: number;
  /** Chord-note energy after the onset / before it (>= 2 means a fresh attack). */
  attackRatio: number;
  /** Cosine between the pre-onset chroma and the previous chord (null when unknown). */
  prevResidual: number | null;
  /** true: expected chord is really there; false: it is not; null: cannot tell. */
  good: boolean | null;
}

function chordPcs(name: ChordName): Set<number> {
  const pcs = new Set<number>();
  CHORD_VOICINGS[name].forEach((f, i) => {
    if (f !== null) pcs.add(pitchClass(OPEN_STRING_MIDI[STRINGS[i]] + f));
  });
  return pcs;
}

/** Average chroma of 4096-sample frames between two sample indices. */
function chromaBetween(clip: Float32Array, sr: number, from: number, to: number, a4: number): Float64Array | null {
  const frames: Float64Array[] = [];
  for (let i = Math.max(0, from); i + 4096 <= Math.min(clip.length, to); i += 2048) {
    frames.push(chromaFromSamples(clip.subarray(i, i + 4096), sr, a4));
  }
  return frames.length ? averageChroma(frames) : null;
}

export function analyzeChord(
  clip: Float32Array,
  sr: number,
  onsetIdx: number,
  expected: ChordName,
  prev: ChordName | null,
  a4 = 440,
): ChordOracle {
  const empty: ChordOracle = {
    ratios: [], missing: [], uncertain: [], extraRatio: 0, attackRatio: 0, prevResidual: null, good: null,
  };
  const spec = longSpectrum(clip, sr, onsetIdx);
  if (!spec) return empty;
  const voicing = CHORD_VOICINGS[expected];
  const ratios: (number | null)[] = [];
  const freqs: { string: StringNumber; ratio: number }[] = [];
  voicing.forEach((fret, i) => {
    if (fret === null) {
      ratios.push(null);
      return;
    }
    const ratio = presenceRatio(spec, midiToFreq(OPEN_STRING_MIDI[STRINGS[i]] + fret, a4));
    ratios.push(ratio);
    freqs.push({ string: STRINGS[i], ratio });
  });
  // A string must also be loud next to the others: leakage of a neighbour string is not a note.
  const typical = Math.max(median(freqs.map((f) => f.ratio)), 1e-9);
  const missing: StringNumber[] = [];
  const uncertain: StringNumber[] = [];
  for (const { string, ratio } of freqs) {
    const rel = ratio / typical;
    if (ratio <= ABSENT_RATIO || rel < ABSENT_REL) missing.push(string);
    else if (ratio < PRESENT_RATIO || rel < PRESENT_REL) uncertain.push(string);
  }

  const pcs = chordPcs(expected);
  const post = chromaBetween(clip, sr, onsetIdx + Math.round(0.15 * sr), onsetIdx + Math.round(0.85 * sr), a4);
  let extraRatio = 0;
  if (post) {
    let inside = 0;
    let total = 0;
    post.forEach((v, pc) => {
      total += v;
      if (pcs.has(pc)) inside += v;
    });
    extraRatio = total > 0 ? 1 - inside / total : 0;
  }
  const pre = chromaBetween(clip, sr, onsetIdx - Math.round(0.35 * sr), onsetIdx - Math.round(0.05 * sr), a4);
  const early = chromaBetween(clip, sr, onsetIdx + Math.round(0.05 * sr), onsetIdx + Math.round(0.45 * sr), a4);
  const sumPcs = (c: Float64Array | null): number => (c ? [...pcs].reduce((s, pc) => s + c[pc], 0) : 0);
  const attackRatio = pre && early ? sumPcs(early) / Math.max(sumPcs(pre), 1e-9) : Infinity;
  const prevResidual = pre && prev ? cosineSimilarity(pre, CHORD_TEMPLATES[prev]) : null;

  let good: boolean | null;
  if (missing.length > 0 || extraRatio > EXTRA_LIMIT) good = false;
  else if (uncertain.length > 0) good = null;
  else good = true;
  return { ratios, missing, uncertain, extraRatio, attackRatio, prevResidual, good };
}

export interface NoteOracle {
  ratio: number;
  /** Frequency of the spectral peak nearest the target (Hz), and its error in cents. */
  peakFreq: number | null;
  cents: number | null;
  /** MIDI of the strongest peak (sub-harmonic corrected), null if nothing. */
  dominantMidi: number | null;
  good: boolean | null;
}

export function analyzeNote(clip: Float32Array, sr: number, onsetIdx: number, targetMidi: number, a4 = 440): NoteOracle {
  const spec = longSpectrum(clip, sr, onsetIdx);
  if (!spec) return { ratio: 0, peakFreq: null, cents: null, dominantMidi: null, good: null };
  const f0 = midiToFreq(targetMidi, a4);
  const ratio = presenceRatio(spec, f0);
  const near = peakNear(spec, f0, 50);
  const cents = 1200 * Math.log2(near.freq / f0);

  let best = Math.floor(70 / spec.binHz);
  for (let k = best; k <= Math.ceil(1400 / spec.binHz); k++) if (spec.mags[k] > spec.mags[best]) best = k;
  let domFreq = peakNear(spec, best * spec.binHz, 10).freq;
  let domMag = spec.mags[best];
  for (const div of [3, 2]) {
    const sub = peakNear(spec, domFreq / div, 30);
    if (sub.mag >= 0.5 * domMag && sub.freq > 70) {
      domFreq = sub.freq;
      domMag = sub.mag;
      break;
    }
  }
  const dominantMidi = Math.round(69 + 12 * Math.log2(domFreq / a4));

  let good: boolean | null;
  if (ratio <= ABSENT_RATIO) good = false;
  else if (ratio < PRESENT_RATIO) good = null;
  // Low strings often sound their octave (or 12th) louder than the fundamental: with the fundamental
  // present, a dominant harmonic of the target is still the target note.
  else good = [0, 12, 19, 24].includes(dominantMidi - targetMidi) || near.mag * 2 >= domMag;
  return { ratio, peakFreq: near.freq, cents, dominantMidi, good };
}

export type Verdict = 'correct' | 'app_fn' | 'app_fp' | 'app_carry' | 'user' | 'ambiguous';
export type SelfLabel = 'bien' | 'mal' | 'no_se' | null;

export interface ClassifyInput {
  appOk: boolean;
  /** Chord the app ranked first (null for notes). */
  appTop1: string | null;
  expected: string;
  prev: string | null;
  category: 'nota' | 'acorde' | 'transicion' | 'trampa';
  /** Oracle result: true = expected thing is in the audio. */
  good: boolean | null;
  attackRatio: number;
  selfLabel: SelfLabel;
}

/** Decides who was wrong: the app, the player, or nobody. */
export function classifyTrial(i: ClassifyInput): Verdict {
  let good = i.good;
  if (good === null) {
    if (i.selfLabel === 'bien') good = true;
    else if (i.selfLabel === 'mal') good = false;
    else return 'ambiguous';
  }
  if (i.appOk && good) return 'correct';
  if (i.appOk && !good) return 'app_fp';
  if (!i.appOk && good) {
    const carried = i.prev !== null && i.appTop1 === i.prev && i.attackRatio >= 2;
    return carried ? 'app_carry' : 'app_fn';
  }
  // Rejected and the expected thing really was not there: right call for a trap, the player's slip otherwise.
  return i.category === 'trampa' ? 'correct' : 'user';
}
