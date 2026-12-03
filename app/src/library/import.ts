/**
 * Import logic for the library: classifies files by name, groups them into songs and
 * stores them in Dexie. No DOM access here, so it can be tested directly.
 *
 * Grouping rules (see songKey):
 * - Files at least two folders deep (picked or dropped folder: "Root/Song/file.gp") are
 *   grouped by their parent folder, and that folder becomes the song's title.
 * - Other files are grouped by base name, without extension, stem keyword, brackets and
 *   separators, lowercased: "Song (Guitar).wav", "Song (Vocals).wav" and "Song.gp" are one song.
 */
import type { AudioBeat, SongFile, SongFileRole, StemKind } from '../core/contracts';
import { db, newSongRecord, saveSong } from '../db';

const TAB_EXTENSIONS = new Set([
  'gp',
  'gp3',
  'gp4',
  'gp5',
  'gpx',
  'gp7',
  'gp8',
  'musicxml',
  'xml',
  'mxl',
  'mid',
  'midi',
  'atex',
  'alphatex',
]);

const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']);

interface StemKeyword {
  /** Normalised words (lowercase, no accents). */
  tokens: readonly string[];
  stem: StemKind;
}

/** Longest phrases first, so "no guitar" wins over "guitar". */
const STEM_KEYWORDS: readonly StemKeyword[] = [
  { tokens: ['no', 'guitar'], stem: 'other' },
  { tokens: ['no', 'guitarra'], stem: 'other' },
  { tokens: ['sin', 'guitarra'], stem: 'other' },
  { tokens: ['sin', 'guitar'], stem: 'other' },
  { tokens: ['instrumental'], stem: 'other' },
  { tokens: ['other'], stem: 'other' },
  { tokens: ['otros'], stem: 'other' },
  { tokens: ['guitar'], stem: 'guitar' },
  { tokens: ['guitarra'], stem: 'guitar' },
  { tokens: ['gtr'], stem: 'guitar' },
  { tokens: ['vocals'], stem: 'vocals' },
  { tokens: ['vocal'], stem: 'vocals' },
  { tokens: ['voice'], stem: 'vocals' },
  { tokens: ['voz'], stem: 'vocals' },
  { tokens: ['voces'], stem: 'vocals' },
  { tokens: ['drums'], stem: 'drums' },
  { tokens: ['drum'], stem: 'drums' },
  { tokens: ['bateria'], stem: 'drums' },
  { tokens: ['bass'], stem: 'bass' },
  { tokens: ['bajo'], stem: 'bass' },
  { tokens: ['piano'], stem: 'piano' },
  { tokens: ['keys'], stem: 'piano' },
];

/** Trailing words that mark the full mix, ignored when grouping. */
const MIX_MARKERS = new Set(['mix', 'original', 'full', 'completa', 'master']);

/** Lowercase, no accents: "batería" -> "bateria". */
function normalizeToken(token: string): string {
  return token
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

/** Words of a name, keeping their case and apostrophes. */
function tokenize(text: string): string[] {
  return text.split(/[^\p{L}\p{N}']+/u).filter((t) => t.length > 0);
}

function splitPath(path: string): string[] {
  return path.split(/[\\/]/).filter((p) => p.length > 0);
}

function lastSegment(path: string): string {
  const parts = splitPath(path);
  return parts[parts.length - 1] ?? '';
}

function extensionOf(file: string): string {
  const dot = file.lastIndexOf('.');
  return dot >= 0 ? file.slice(dot + 1).toLowerCase() : '';
}

function baseWithoutExtension(file: string): string {
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : file;
}

function isBeatsName(file: string): boolean {
  const lower = file.toLowerCase();
  return lower === 'beats.json' || lower.endsWith('.beats.json');
}

function beatsBaseName(file: string): string {
  const suffix = file.toLowerCase().endsWith('.beats.json') ? '.beats.json' : 'beats.json';
  return file.slice(0, file.length - suffix.length);
}

function prettify(text: string): string {
  return text.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Finds the stem keyword in normalised words. Returns the last match, if any. */
function findStem(words: readonly string[]): { stem: StemKind; start: number; length: number } | null {
  let found: { stem: StemKind; start: number; length: number } | null = null;
  let i = 0;
  while (i < words.length) {
    const kw = STEM_KEYWORDS.find((k) => k.tokens.every((t, j) => words[i + j] === t));
    if (kw) {
      found = { stem: kw.stem, start: i, length: kw.tokens.length };
      i += kw.tokens.length;
    } else {
      i++;
    }
  }
  return found;
}

/**
 * Role of a file from its name. Audio is a 'stem' when the name contains a stem keyword
 * (for example "(Guitar)", "_vocals", "- batería", "guitar.wav"), otherwise 'mix'.
 * Returns 'beats' for beats.json files and null for unsupported files.
 */
export function classifyFile(name: string): { role: SongFileRole; stem?: StemKind } | 'beats' | null {
  const file = lastSegment(name);
  if (isBeatsName(file)) return 'beats';
  const ext = extensionOf(file);
  if (TAB_EXTENSIONS.has(ext)) return { role: 'tab' };
  if (!AUDIO_EXTENSIONS.has(ext)) return null;
  const found = findStem(tokenize(baseWithoutExtension(file)).map(normalizeToken));
  return found ? { role: 'stem', stem: found.stem } : { role: 'mix' };
}

/** Title words of a file name: no extension, no stem keyword, no brackets or separators. */
function titleFromFile(file: string): string {
  const beats = isBeatsName(file);
  const words = tokenize(beats ? beatsBaseName(file) : baseWithoutExtension(file));
  if (!beats && AUDIO_EXTENSIONS.has(extensionOf(file))) {
    const found = findStem(words.map(normalizeToken));
    if (found) words.splice(found.start, found.length);
    // "Song (mix).mp3" (written by tools/preparar_cancion.py) groups with "Song.gp".
    const last = words.length > 1 ? normalizeToken(words[words.length - 1]) : '';
    if (MIX_MARKERS.has(last)) words.pop();
  }
  return words.join(' ');
}

/**
 * Grouping key of a file. Files two or more folders deep use the parent folder path;
 * the rest use the title (lowercased). A folder-only file (e.g. "Song/guitar.wav") uses
 * its folder name, so it groups with "Song/Song.gp".
 */
export function songKey(path: string): string {
  const parts = splitPath(path);
  const dirs = parts.slice(0, -1);
  const file = parts[parts.length - 1] ?? '';
  if (dirs.length >= 2) return dirs.join('/').toLowerCase();
  const title = titleFromFile(file).toLowerCase();
  if (title === '' && dirs.length === 1) return dirs[0].toLowerCase();
  return title;
}

/** Display title of one file: its folder name (deep files) or its cleaned name. */
function displayTitle(path: string): string {
  const parts = splitPath(path);
  const dirs = parts.slice(0, -1);
  if (dirs.length >= 2) return prettify(dirs[dirs.length - 1]);
  const title = titleFromFile(parts[parts.length - 1] ?? '');
  if (title !== '') return title;
  return dirs.length === 1 ? prettify(dirs[0]) : '';
}

/** Folder label: the top-level folder for deep files, otherwise 'General'. */
function folderOf(path: string): string {
  const dirs = splitPath(path).slice(0, -1);
  if (dirs.length < 2) return 'General';
  return prettify(dirs[0]) || 'General';
}

export interface ImportGroup {
  key: string;
  title: string;
  folder: string;
  /** Recognised tab and audio files, by index into the input array. */
  items: { index: number; role: SongFileRole; stem?: StemKind }[];
  /** Index of a beats.json file in the input array, if any. */
  beatsIndex?: number;
}

/** Groups files into songs. Unsupported files are skipped. Groups keep first-seen order. */
export function groupFiles(files: { name: string; path: string }[]): ImportGroup[] {
  const groups = new Map<string, ImportGroup>();
  files.forEach((f, index) => {
    const cls = classifyFile(f.name);
    if (cls === null) return;
    const path = f.path || f.name;
    const key = songKey(path);
    let group = groups.get(key);
    if (!group) {
      group = { key, title: '', folder: folderOf(path), items: [] };
      groups.set(key, group);
    }
    if (!group.title) group.title = displayTitle(path);
    if (cls === 'beats') {
      group.beatsIndex ??= index;
      return;
    }
    group.items.push({ index, role: cls.role, stem: cls.stem });
  });
  for (const group of groups.values()) {
    if (!group.title) group.title = 'Sin título';
  }
  return [...groups.values()];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Beat times are compared at millisecond resolution. */
function beatKey(seconds: number): number {
  return Math.round(seconds * 1000);
}

/**
 * Reads a beats file. Accepts `{ bpm, beats: [{ time, downbeat }] }` or
 * `{ beats: [number], downbeats: [number] }`. Returns null when the text is not valid.
 */
export function parseBeatsJson(text: string): { bpm: number | null; beats: AudioBeat[] } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || !Array.isArray(data.beats)) return null;
  const raw: unknown[] = data.beats;
  const bpm = isFiniteNumber(data.bpm) && data.bpm > 0 ? data.bpm : null;

  let beats: AudioBeat[];
  if (raw.length > 0 && isRecord(raw[0])) {
    beats = [];
    for (const item of raw) {
      if (!isRecord(item) || !isFiniteNumber(item.time)) return null;
      beats.push({ time: item.time, downbeat: item.downbeat === true });
    }
  } else {
    if (!raw.every(isFiniteNumber)) return null;
    const downbeats = new Set(
      Array.isArray(data.downbeats)
        ? data.downbeats.filter(isFiniteNumber).map((t) => beatKey(t))
        : [],
    );
    beats = raw.map((time) => ({ time, downbeat: downbeats.has(beatKey(time)) }));
  }
  beats.sort((a, b) => a.time - b.time);
  return { bpm, beats };
}

function relativePathOf(file: File): string {
  return file.webkitRelativePath || file.name;
}

/**
 * Imports files as songs. Files with the same title and folder as an existing song are
 * added to that song (same file name replaces the old file). Returns the ids of the
 * songs created or updated.
 */
export async function importFiles(files: File[]): Promise<number[]> {
  const groups = groupFiles(files.map((f) => ({ name: f.name, path: relativePathOf(f) })));
  const existing = await db.songs.toArray();
  const ids: number[] = [];

  for (const group of groups) {
    const beatsFile = group.beatsIndex !== undefined ? files[group.beatsIndex] : undefined;
    const beats = beatsFile ? parseBeatsJson(await beatsFile.text()) : null;
    if (group.items.length === 0 && !beats) continue;

    const newFiles: SongFile[] = group.items.map((item) => {
      const file = files[item.index];
      return {
        role: item.role,
        ...(item.stem ? { stem: item.stem } : {}),
        name: file.name,
        blob: file,
      };
    });

    const match = existing.find((s) => s.title === group.title && s.folder === group.folder);
    if (match) {
      const names = new Set(newFiles.map((f) => f.name));
      match.files = [...match.files.filter((f) => !names.has(f.name)), ...newFiles];
      if (beats) {
        match.beats = beats.beats;
        match.bpm = beats.bpm ?? match.bpm;
      }
      ids.push(await saveSong(match));
      continue;
    }

    if (newFiles.length === 0) continue;
    const song = newSongRecord({
      title: group.title,
      folder: group.folder,
      files: newFiles,
      beats: beats?.beats ?? null,
      bpm: beats?.bpm ?? null,
    });
    const id = await saveSong(song);
    existing.push({ ...song, id });
    ids.push(id);
  }
  return ids;
}
