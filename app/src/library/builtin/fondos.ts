/* Photos of the band shown behind the play screen (public/fondos). */
const FONDOS: [RegExp, string[]][] = [
  [/intoxicados/i, ['intoxicados-1', 'intoxicados-2', 'intoxicados-3', 'intoxicados-4']],
  [/calamaro/i, ['andres-calamaro-1']],
  [/callejeros/i, ['callejeros-1']],
  [/^[aá]rbol$/i, ['arbol-1']],
  [/van morrison/i, ['van-morrison-1']],
  [/troggs/i, ['the-troggs-1']],
  [/smiths/i, ['the-smiths-1']],
  [/cranberries/i, ['the-cranberries-1']],
  [/santana/i, ['santana-1']],
  [/ritchie valens/i, ['ritchie-valens-1']],
  [/lynyrd/i, ['lynyrd-skynyrd-1']],
  [/piojos/i, ['los-piojos-1']],
  [/cadillacs/i, ['los-fabulosos-cadillacs-1']],
  [/enanitos/i, ['los-enanitos-verdes-1']],
  [/aut[eé]nticos decadentes/i, ['los-autenticos-decadentes-1']],
  [/vela puerca/i, ['la-vela-puerca-1']],
  [/johnny cash/i, ['johnny-cash-1']],
  [/lennon/i, ['john-lennon-1']],
  [/hendrix/i, ['jimi-hendrix-1']],
  [/harry styles/i, ['harry-styles-1']],
  [/green day/i, ['green-day-1']],
  [/creedence/i, ['creedence-1']],
  [/ciro/i, ['ciro-y-los-persas-1']],
  [/bob marley/i, ['bob-marley-1']],
  [/ben e\. king/i, ['ben-e-king-1']],
  [/arctic monkeys/i, ['arctic-monkeys-1']],
  [/^america$/i, ['america-1']],
  [/almendra/i, ['almendra-1']],
  [/beatles/i, ['the-beatles-1']],
  [/john denver/i, ['john-denver-1']],
];

/** URLs of the photos for an artist (empty: none available, no background). */
export function backdropsFor(artist: string): string[] {
  const f = FONDOS.find(([re]) => re.test(artist.trim()));
  return f ? f[1].map((n) => `${import.meta.env.BASE_URL}fondos/${n}.jpg`) : [];
}
