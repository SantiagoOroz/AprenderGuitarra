/**
 * Sound that ships with a built-in song: the recording played along with the ribbon
 * ("Escuchar la canción"). The file lives in public/audio and is copied into the song the first
 * time it is opened. `offsetMs` is where bar 1 starts in the recording.
 */
import { getSong, saveSong } from '../../db';

interface BundledAudio {
  file: string;
  name: string;
  offsetMs: number;
}

const BUNDLED: Record<string, BundledAudio> = {
  'intoxicados/fuego': {
    file: 'audio/intoxicados-fuego-cover.mp3',
    name: 'Cover - Intoxicados - Fuego.mp3',
    offsetMs: 170,
  },
};

/** Adds the bundled recording to a built-in song that has no audio yet. Returns true if it changed the song. */
export async function ensureBundledAudio(songId: number): Promise<boolean> {
  const rec = await getSong(songId);
  const info = rec?.cifra?.builtinId ? BUNDLED[rec.cifra.builtinId] : undefined;
  if (!rec || !info) return false;
  if (rec.files.some((f) => f.role === 'mix' || f.role === 'stem')) return false;
  const res = await fetch(`${import.meta.env.BASE_URL}${info.file}`);
  if (!res.ok) return false;
  const blob = await res.blob();
  await saveSong({
    ...rec,
    audioOffsetMs: info.offsetMs,
    files: [...rec.files, { role: 'mix', name: info.name, blob }],
  });
  return true;
}
