/** Sung timing of the built-in songs that have it (karaoke fill, syllable by syllable). */
import { TICKS_PER_QUARTER } from '../../practice/expected';
import { phraseFromWords, type KPhrase } from '../../practice/karaoke';
import { FUEGO_LYRICS } from './fuegoLyrics';

const TIMED: Record<string, ReadonlyArray<readonly [string, ReadonlyArray<readonly [number, number]>]>> = {
  'intoxicados/fuego': FUEGO_LYRICS,
};

/** Phrases with the time of each syllable, or null when the song has no cover timing. */
export function timedLyrics(builtinId: string | undefined): KPhrase[] | null {
  const src = builtinId ? TIMED[builtinId] : undefined;
  if (!src) return null;
  const phrases = src.map(([text, words]) =>
    phraseFromWords(
      text,
      words.map(([start, end]) => ({ start, end })),
      TICKS_PER_QUARTER,
    ),
  );
  // a syllable never runs into the next one
  const all = phrases.flatMap((p) => p.syl);
  for (let i = 0; i + 1 < all.length; i++) all[i].t1 = Math.max(all[i].t0, Math.min(all[i].t1, all[i + 1].t0));
  for (const p of phrases) p.end = p.syl[p.syl.length - 1].t1;
  return phrases;
}
