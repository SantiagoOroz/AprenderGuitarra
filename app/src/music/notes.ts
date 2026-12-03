/** Note, frequency and guitar-fretboard helpers. MIDI 69 = A4. */

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
/** Spanish solfège names, optional display. */
export const NOTE_NAMES_ES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'] as const;

export const DEFAULT_A4 = 440;

/** Guitar string numbering: 1 = high E (e), 6 = low E. */
export type StringNumber = 1 | 2 | 3 | 4 | 5 | 6;

/** MIDI number of each open string in standard tuning (E2 A2 D3 G3 B3 E4). */
export const OPEN_STRING_MIDI: Readonly<Record<StringNumber, number>> = {
  6: 40, // E2
  5: 45, // A2
  4: 50, // D3
  3: 55, // G3
  2: 59, // B3
  1: 64, // E4
};

export function freqToMidi(freq: number, a4 = DEFAULT_A4): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function midiToFreq(midi: number, a4 = DEFAULT_A4): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

/** "E2", "C#4". Octave numbering: C4 = MIDI 60. */
export function midiToName(midi: number, options: { spanish?: boolean } = {}): string {
  const r = Math.round(midi);
  const octave = Math.floor(r / 12) - 1;
  const names = options.spanish ? NOTE_NAMES_ES : NOTE_NAMES;
  return `${names[pitchClass(r)]}${octave}`;
}

const LETTER_OFFSET: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Parses "E2", "C#4", "Bb3" (English names). Returns null if invalid. */
export function nameToMidi(name: string): number | null {
  const m = /^([A-G])(#|b)?(-?\d+)$/.exec(name.trim());
  if (!m) return null;
  let pc = LETTER_OFFSET[m[1]];
  if (m[2] === '#') pc += 1;
  if (m[2] === 'b') pc -= 1;
  const octave = Number(m[3]);
  return (octave + 1) * 12 + pc;
}

/** Signed cents between `freq` and the equal-tempered pitch of `targetMidi`. */
export function centsOff(freq: number, targetMidi: number, a4 = DEFAULT_A4): number {
  return 1200 * Math.log2(freq / midiToFreq(targetMidi, a4));
}

export interface NearestNote {
  midi: number;
  name: string;
  cents: number;
}

/** Nearest equal-tempered note to `freq`, with the deviation in cents. */
export function nearestNote(freq: number, a4 = DEFAULT_A4): NearestNote {
  const midi = Math.round(freqToMidi(freq, a4));
  return { midi, name: midiToName(midi), cents: centsOff(freq, midi, a4) };
}

/** MIDI number of `fret` on `string` (standard tuning unless `open` is given). */
export function fretToMidi(
  string: StringNumber,
  fret: number,
  open: Readonly<Record<StringNumber, number>> = OPEN_STRING_MIDI,
): number {
  return open[string] + fret;
}

/** Letter name of an open string, e.g. "E" for string 6. */
export function openStringName(string: StringNumber): string {
  return midiToName(OPEN_STRING_MIDI[string]).replace(/\d+$/, '');
}
