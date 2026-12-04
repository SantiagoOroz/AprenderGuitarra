/**
 * Karaoke lyrics: phrases with the time of every syllable, so the line can be filled in
 * smoothly while it is sung. Pure functions, no DOM. Times are song ticks.
 */
import type { LyricMark } from './ribbonModel';

export interface KSyllable {
  /** Text of the syllable; the last one of a word keeps the space that follows it. */
  text: string;
  t0: number;
  t1: number;
}

export interface KPhrase {
  text: string;
  /** First and last tick of the phrase (first syllable starts, last one ends). */
  start: number;
  end: number;
  syl: KSyllable[];
}

/** Word with its sung time, in beats (quarter notes) from the start of the song. */
export interface TimedWord {
  start: number;
  end: number;
}

const V = 'aeiouáéíóúüAEIOUÁÉÍÓÚÜ';
const STRONG = 'aeoáéóAEOÁÉÓ';
const INSEPARABLE = /^(pr|pl|br|bl|tr|dr|cr|cl|gr|gl|fr|fl|ch|ll|rr)$/i;

/** Rough Spanish syllables: a vowel group per syllable, consonants go with the next vowel. */
export function syllables(word: string): string[] {
  const chars = [...word];
  const isV = (c: string | undefined): boolean => c !== undefined && V.includes(c);
  // vowel groups (a hiatus splits two vowels into two groups)
  const nuclei: [number, number][] = [];
  for (let i = 0; i < chars.length; i++) {
    if (!isV(chars[i])) continue;
    let j = i + 1;
    while (j < chars.length && isV(chars[j])) {
      const a = chars[j - 1];
      const b = chars[j];
      const hiatus = (STRONG.includes(a) && STRONG.includes(b)) || 'íúÍÚ'.includes(a) || 'íúÍÚ'.includes(b);
      if (hiatus) break;
      j++;
    }
    nuclei.push([i, j]);
    i = j - 1;
  }
  if (nuclei.length <= 1) return [word];
  const cuts: number[] = [];
  for (let k = 0; k + 1 < nuclei.length; k++) {
    const end = nuclei[k][1];
    const next = nuclei[k + 1][0];
    const run = next - end;
    let keep = 0;
    if (run === 2) keep = INSEPARABLE.test(chars[end] + chars[end + 1]) ? 0 : 1;
    else if (run >= 3) keep = INSEPARABLE.test(chars[next - 2] + chars[next - 1]) ? run - 2 : run - 1;
    cuts.push(end + keep);
  }
  const out: string[] = [];
  let from = 0;
  for (const c of cuts) {
    out.push(chars.slice(from, c).join(''));
    from = c;
  }
  out.push(chars.slice(from).join(''));
  return out;
}

/** Builds a phrase from its text and the time of each word (words are split on spaces). */
export function phraseFromWords(text: string, words: readonly TimedWord[], ticksPerQuarter: number): KPhrase {
  const parts = text.split(/\s+/).filter(Boolean);
  const syl: KSyllable[] = [];
  parts.forEach((w, wi) => {
    const t = words[Math.min(wi, words.length - 1)];
    const s = syllables(w);
    const weights = s.map((x) => Math.max(1, [...x].filter((ch) => V.includes(ch)).length) + 0.4);
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    s.forEach((part, si) => {
      const a = t.start + ((t.end - t.start) * acc) / total;
      acc += weights[si];
      const b = t.start + ((t.end - t.start) * acc) / total;
      const last = si === s.length - 1 && wi < parts.length - 1;
      syl.push({ text: last ? `${part} ` : part, t0: a * ticksPerQuarter, t1: b * ticksPerQuarter });
    });
  });
  return { text: parts.join(' '), start: syl[0]?.t0 ?? 0, end: syl[syl.length - 1]?.t1 ?? 0, syl };
}

/**
 * Phrases from the words of a chord sheet (no cover timing): each text is sung from its
 * mark to a little before the next one, spread over its words by size.
 */
export function phrasesFromMarks(marks: readonly LyricMark[], totalTicks: number, ticksPerQuarter: number): KPhrase[] {
  const out: KPhrase[] = [];
  marks.forEach((m, i) => {
    if (!m.text) return;
    const next = marks[i + 1]?.tick ?? totalTicks;
    const len = Math.max(ticksPerQuarter, (next - m.tick) * 0.9);
    const words = m.text.split(/\s+/).filter(Boolean);
    const sizes = words.map((w) => w.length + 1);
    const sum = sizes.reduce((a, b) => a + b, 0);
    let acc = 0;
    const timed: TimedWord[] = words.map((_, k) => {
      const a = m.tick + (len * acc) / sum;
      acc += sizes[k];
      const b = m.tick + (len * acc) / sum;
      return { start: a / ticksPerQuarter, end: b / ticksPerQuarter };
    });
    out.push(phraseFromWords(m.text, timed, ticksPerQuarter));
  });
  return out;
}

/**
 * Index of the phrase to show now: the one being sung, or the next one once the previous
 * ended (and at the latest `leadTicks` before it starts). -1 before there is any phrase.
 */
export function phraseIndexAt(phrases: readonly KPhrase[], tick: number, leadTicks: number): number {
  let idx = -1;
  for (let i = 0; i < phrases.length; i++) {
    const p = phrases[i];
    const prevEnd = i > 0 ? phrases[i - 1].end : -Infinity;
    const from = Math.max(prevEnd, p.start - leadTicks);
    if (tick >= from) idx = i;
    else break;
  }
  return idx;
}

/** How much of a syllable is sung at `tick`, 0 to 1. */
export function syllableFill(s: KSyllable, tick: number): number {
  if (tick <= s.t0) return 0;
  if (tick >= s.t1) return 1;
  return (tick - s.t0) / Math.max(1, s.t1 - s.t0);
}
