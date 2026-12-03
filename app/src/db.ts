/**
 * IndexedDB storage (Dexie) for the library: songs, practice attempts and recordings.
 * Everything stays in this browser; nothing is uploaded.
 */
import Dexie, { type Table } from 'dexie';
import type { AttemptRecord, RecordingRecord, SongRecord } from './core/contracts';
import type { DiagTrial } from './practice/diagTypes';

export class AppDb extends Dexie {
  songs!: Table<SongRecord, number>;
  attempts!: Table<AttemptRecord, number>;
  recordings!: Table<RecordingRecord, number>;
  diagTrials!: Table<DiagTrial, number>;

  constructor() {
    super('aprender-guitarra');
    this.version(1).stores({
      songs: '++id, title, folder, lastPlayedAt',
      attempts: '++id, songId, date',
      recordings: '++id, attemptId, date',
    });
    this.version(2).stores({ diagTrials: '++id, sessionId, category, timestamp' });
  }
}

export const db = new AppDb();

const MB = 1024 * 1024;

/** All songs, sorted by title. */
export function listSongs(): Promise<SongRecord[]> {
  return db.songs.orderBy('title').toArray();
}

export function getSong(id: number): Promise<SongRecord | undefined> {
  return db.songs.get(id);
}

/** Inserts or replaces a song. Returns its id. */
export function saveSong(song: SongRecord): Promise<number> {
  return db.songs.put(song);
}

/** Deletes a song together with its attempts and their recordings. */
export async function deleteSong(id: number): Promise<void> {
  await db.transaction('rw', db.songs, db.attempts, db.recordings, async () => {
    const attempts = await db.attempts.where('songId').equals(id).toArray();
    const attemptIds = attempts
      .map((a) => a.id)
      .filter((x): x is number => x !== undefined);

    const recordingIds = new Set<number>();
    for (const a of attempts) {
      if (a.recordingId !== null && a.recordingId !== undefined) recordingIds.add(a.recordingId);
    }
    if (attemptIds.length > 0) {
      const linked = await db.recordings.where('attemptId').anyOf(attemptIds).primaryKeys();
      for (const key of linked) recordingIds.add(key);
    }

    await db.recordings.bulkDelete([...recordingIds]);
    await db.attempts.bulkDelete(attemptIds);
    await db.songs.delete(id);
  });
}

/** Marks a song as played now. */
export async function touchSong(id: number): Promise<void> {
  await db.songs.update(id, { lastPlayedAt: Date.now() });
}

export function addAttempt(attempt: AttemptRecord): Promise<number> {
  return db.attempts.add(attempt);
}

/**
 * Attempts sorted by date (oldest first). A song id returns that song's attempts;
 * `null` returns every attempt, warm-ups and generated exercises included.
 */
export function listAttempts(songId: number | null): Promise<AttemptRecord[]> {
  const query =
    songId === null ? db.attempts.toCollection() : db.attempts.where('songId').equals(songId);
  return query.sortBy('date');
}

export function addRecording(recording: RecordingRecord): Promise<number> {
  return db.recordings.add(recording);
}

export function getRecording(id: number): Promise<RecordingRecord | undefined> {
  return db.recordings.get(id);
}

export async function setAttemptRecording(attemptId: number, recordingId: number): Promise<void> {
  await db.attempts.update(attemptId, { recordingId });
}

/** Asks the browser to keep this origin's data (avoids eviction). Never throws. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.persist) return false;
    return await storage.persist();
  } catch {
    return false;
  }
}

/** Storage used and quota in MB, or null when the browser does not report it. */
export async function storageEstimate(): Promise<{ usedMB: number; quotaMB: number } | null> {
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.estimate) return null;
    const estimate = await storage.estimate();
    if (typeof estimate.usage !== 'number' || typeof estimate.quota !== 'number') return null;
    return { usedMB: estimate.usage / MB, quotaMB: estimate.quota / MB };
  } catch {
    return null;
  }
}

/** A new song with default settings. Fields not given in `partial` take the defaults. */
export function newSongRecord(partial: Partial<SongRecord> = {}): SongRecord {
  return {
    title: '',
    artist: '',
    folder: 'General',
    files: [],
    addedAt: Date.now(),
    lastPlayedAt: null,
    trackIndex: 0,
    audioOffsetMs: 0,
    syncPoints: [],
    bpm: null,
    beats: null,
    stemVolumes: { guitar: 0 },
    semitones: 0,
    ...partial,
  };
}
