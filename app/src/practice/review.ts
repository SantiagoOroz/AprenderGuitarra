/**
 * Spaced repetition of song sections. A section (song + bar range) enters the review list
 * when an attempt on it scores at least 85; its interval then grows 1, 3, 7, 14, 30 days.
 * A poor attempt (below 60) brings the interval back to 1 day.
 *
 * Pure logic plus localStorage persistence ('ag.reviews'). The list can always be rebuilt
 * from the attempt history with `syncReviews`.
 */
import type { AttemptRecord } from '../core/contracts';
import { readJSON, writeJSON } from '../storage';

export interface ReviewItem {
  songId: number;
  fromBar: number;
  toBar: number;
  title: string;
  /** Days until the next review. */
  interval: number;
  /** Epoch ms when the section is due. */
  due: number;
  lastScore: number | null;
}

export const REVIEW_INTERVALS: readonly number[] = [1, 3, 7, 14, 30];
export const REVIEW_KEY = 'ag.reviews';

const DAY_MS = 24 * 60 * 60 * 1000;
const PASS_SCORE = 85;
const FAIL_SCORE = 60;

/** The next interval after `current`, capped at the last one. */
function nextInterval(current: number): number {
  return REVIEW_INTERVALS.find((d) => d > current) ?? REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1];
}

/**
 * Returns a new list with the review state after `attempt`. Attempts without a song (warm-ups)
 * change nothing. The input list is not mutated.
 *
 * - score >= 85: creates the item (interval 1 day) or advances it to the next interval.
 * - score < 60: an existing item goes back to 1 day.
 * - 60..84: an existing item keeps its interval.
 * Items are only created by passing scores; a bad attempt never creates one.
 */
export function updateReview(
  items: ReviewItem[],
  attempt: AttemptRecord,
  songTitle: string,
  now: number = Date.now(),
): ReviewItem[] {
  const songId = attempt.songId;
  if (songId === null) return items.slice();

  const total = attempt.score.total;
  const index = items.findIndex(
    (i) => i.songId === songId && i.fromBar === attempt.fromBar && i.toBar === attempt.toBar,
  );
  const current = index >= 0 ? items[index] : null;
  const title = songTitle || current?.title || '';

  let interval: number;
  if (total >= PASS_SCORE) {
    interval = current ? nextInterval(current.interval) : REVIEW_INTERVALS[0];
  } else {
    if (!current) return items.slice();
    interval = total < FAIL_SCORE ? REVIEW_INTERVALS[0] : current.interval;
  }

  const item: ReviewItem = {
    songId,
    fromBar: attempt.fromBar,
    toBar: attempt.toBar,
    title,
    interval,
    due: now + interval * DAY_MS,
    lastScore: total,
  };

  if (index >= 0) {
    const next = items.slice();
    next[index] = item;
    return next;
  }
  return [...items, item];
}

/** Items due at `now` (or earlier), oldest due first. */
export function dueItems(items: ReviewItem[], now: number = Date.now()): ReviewItem[] {
  return items.filter((i) => i.due <= now).sort((a, b) => a.due - b.due);
}

function isReviewItem(v: unknown): v is ReviewItem {
  if (v === null || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.songId === 'number' &&
    typeof r.fromBar === 'number' &&
    typeof r.toBar === 'number' &&
    typeof r.title === 'string' &&
    typeof r.interval === 'number' &&
    typeof r.due === 'number' &&
    (r.lastScore === null || typeof r.lastScore === 'number')
  );
}

/** Stored review list. Invalid entries are dropped. */
export function loadReviews(): ReviewItem[] {
  const raw = readJSON<unknown>(REVIEW_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isReviewItem);
}

/** Saves the review list. Returns false when it could not be stored. */
export function saveReviews(items: ReviewItem[]): boolean {
  return writeJSON(REVIEW_KEY, items);
}

/**
 * Rebuilds the review list from the whole attempt history, replaying attempts oldest first
 * with each attempt's own date as "now". `titles` maps song id to title.
 */
export function syncReviews(attempts: AttemptRecord[], titles: Map<number, string>): ReviewItem[] {
  const ordered = [...attempts].sort((a, b) => a.date - b.date);
  let items: ReviewItem[] = [];
  for (const attempt of ordered) {
    if (attempt.songId === null) continue;
    items = updateReview(items, attempt, titles.get(attempt.songId) ?? '', attempt.date);
  }
  return items;
}
