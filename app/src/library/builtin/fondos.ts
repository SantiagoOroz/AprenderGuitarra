/* Photos of the band shown behind the play screen (public/fondos). */
const FONDOS: { artist: RegExp; files: string[] }[] = [
  { artist: /intoxicados/i, files: ['intoxicados-1.jpg', 'intoxicados-2.jpg', 'intoxicados-3.jpg', 'intoxicados-4.jpg'] },
];

/** URLs of the photos for an artist (empty: none available). */
export function backdropsFor(artist: string): string[] {
  const f = FONDOS.find((x) => x.artist.test(artist));
  return f ? f.files.map((n) => `${import.meta.env.BASE_URL}fondos/${n}`) : [];
}
