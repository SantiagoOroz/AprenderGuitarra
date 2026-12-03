import { OPEN_STRING_MIDI, pitchClass, type StringNumber } from './notes';

/**
 * Open-chord voicings, listed low E -> high e (6 entries). `null` = string not played.
 * F is a barre chord, kept as a "power user" option.
 */
export const CHORD_VOICINGS = {
  E: [0, 2, 2, 1, 0, 0],
  Em: [0, 2, 2, 0, 0, 0],
  A: [null, 0, 2, 2, 2, 0],
  Am: [null, 0, 2, 2, 1, 0],
  D: [null, null, 0, 2, 3, 2],
  Dm: [null, null, 0, 2, 3, 1],
  C: [null, 3, 2, 0, 1, 0],
  G: [3, 2, 0, 0, 0, 3],
  F: [1, 3, 3, 2, 1, 1],
} as const satisfies Record<string, readonly (number | null)[]>;

export type ChordName = keyof typeof CHORD_VOICINGS;

export const ALL_CHORDS = Object.keys(CHORD_VOICINGS) as ChordName[];
/** The eight chords of the Phase-1 success protocol. */
export const PHASE1_CHORDS: readonly ChordName[] = ['E', 'Em', 'A', 'Am', 'D', 'Dm', 'C', 'G'];

/** String numbers corresponding to the voicing array indices (low E first). */
const VOICING_STRINGS: readonly StringNumber[] = [6, 5, 4, 3, 2, 1];

export function chordFrets(name: ChordName): readonly (number | null)[] {
  return CHORD_VOICINGS[name];
}

/**
 * Template: pitch-class weight = number of strings in the open voicing sounding that
 * pitch class (root and fifth typically 2 or more, third 1 to 2).
 */
export function chordTemplate(name: ChordName): Float64Array {
  const t = new Float64Array(12);
  const frets = CHORD_VOICINGS[name];
  frets.forEach((fret, idx) => {
    if (fret === null) return;
    const midi = OPEN_STRING_MIDI[VOICING_STRINGS[idx]] + fret;
    t[pitchClass(midi)] += 1;
  });
  return t;
}

export const CHORD_TEMPLATES: Readonly<Record<ChordName, Float64Array>> = Object.fromEntries(
  ALL_CHORDS.map((c) => [c, chordTemplate(c)]),
) as Record<ChordName, Float64Array>;

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < 12; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function scoreChroma(chroma: ArrayLike<number>, template: ArrayLike<number>): number {
  return cosineSimilarity(chroma, template);
}

export interface ChordScore {
  chord: ChordName;
  score: number;
}

/** The other chord whose template is most similar (cosine) to `name`. Used as the "trap" in trap mode. */
export function mostSimilarChord(name: ChordName): ChordName {
  const others = ALL_CHORDS.filter((c) => c !== name);
  let best = others[0];
  let bestScore = -Infinity;
  for (const c of others) {
    const s = cosineSimilarity(CHORD_TEMPLATES[name], CHORD_TEMPLATES[c]);
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return best;
}

/** All candidate chords sorted by cosine similarity, best first. */
export function rankChords(
  chroma: ArrayLike<number>,
  chords: readonly ChordName[] = ALL_CHORDS,
): ChordScore[] {
  return chords
    .map((chord) => ({ chord, score: scoreChroma(chroma, CHORD_TEMPLATES[chord]) }))
    .sort((a, b) => b.score - a.score);
}
