import { describe, expect, it } from 'vitest';
import { dueItems, syncReviews, updateReview, type ReviewItem } from '../src/practice/review';
import type { AttemptRecord } from '../src/core/contracts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

function attempt(
  total: number,
  date: number,
  opts: { songId?: number | null; fromBar?: number; toBar?: number } = {},
): AttemptRecord {
  return {
    songId: opts.songId === undefined ? 1 : opts.songId,
    date,
    mode: 'play',
    fromBar: opts.fromBar ?? 1,
    toBar: opts.toBar ?? 4,
    speed: 1,
    score: {
      total,
      notesPct: total,
      timingPct: total,
      cleanPct: total,
      hits: 0,
      misses: 0,
      meanOffsetMs: 0,
      early: 0,
      late: 0,
    },
    bars: [],
    recordingId: null,
  };
}

describe('updateReview', () => {
  it('creates an item with a 1 day interval after a passing score', () => {
    const items = updateReview([], attempt(90, NOW), 'Mi canción', NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      songId: 1,
      fromBar: 1,
      toBar: 4,
      title: 'Mi canción',
      interval: 1,
      due: NOW + DAY,
      lastScore: 90,
    });
  });

  it('advances through 1, 3, 7, 14, 30 and stays at 30', () => {
    let items: ReviewItem[] = [];
    const seen: number[] = [];
    for (let i = 0; i < 7; i++) {
      items = updateReview(items, attempt(85, NOW + i), 'X', NOW);
      seen.push(items[0].interval);
    }
    expect(seen).toEqual([1, 3, 7, 14, 30, 30, 30]);
  });

  it('a score below 60 resets an existing item to 1 day', () => {
    let items = updateReview([], attempt(95, NOW), 'X', NOW);
    items = updateReview(items, attempt(95, NOW), 'X', NOW);
    expect(items[0].interval).toBe(3);
    items = updateReview(items, attempt(40, NOW + 1), 'X', NOW + 1000);
    expect(items[0].interval).toBe(1);
    expect(items[0].due).toBe(NOW + 1000 + DAY);
    expect(items[0].lastScore).toBe(40);
  });

  it('a score between 60 and 84 keeps the interval and reschedules from now', () => {
    let items = updateReview([], attempt(90, NOW), 'X', NOW);
    items = updateReview(items, attempt(90, NOW), 'X', NOW);
    expect(items[0].interval).toBe(3);
    items = updateReview(items, attempt(70, NOW + 5), 'X', NOW + 5);
    expect(items[0].interval).toBe(3);
    expect(items[0].due).toBe(NOW + 5 + 3 * DAY);
  });

  it('does not create an item from a score below 85', () => {
    expect(updateReview([], attempt(84, NOW), 'X', NOW)).toEqual([]);
    expect(updateReview([], attempt(10, NOW), 'X', NOW)).toEqual([]);
  });

  it('ignores attempts without a song and does not mutate the input', () => {
    const before = updateReview([], attempt(90, NOW), 'X', NOW);
    const snapshot = JSON.stringify(before);
    const after = updateReview(before, attempt(95, NOW, { songId: null }), 'X', NOW);
    expect(after).toEqual(before);
    expect(JSON.stringify(before)).toBe(snapshot);
    const advanced = updateReview(before, attempt(95, NOW), 'X', NOW);
    expect(advanced).not.toBe(before);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('keeps separate items per bar range', () => {
    let items = updateReview([], attempt(90, NOW, { fromBar: 1, toBar: 4 }), 'X', NOW);
    items = updateReview(items, attempt(90, NOW, { fromBar: 5, toBar: 8 }), 'X', NOW);
    expect(items).toHaveLength(2);
    items = updateReview(items, attempt(90, NOW, { fromBar: 1, toBar: 4 }), 'X', NOW);
    expect(items.find((i) => i.fromBar === 1)?.interval).toBe(3);
    expect(items.find((i) => i.fromBar === 5)?.interval).toBe(1);
  });
});

describe('dueItems', () => {
  it('returns only items due at now, oldest due first', () => {
    const items: ReviewItem[] = [
      { songId: 1, fromBar: 1, toBar: 2, title: 'A', interval: 1, due: NOW + 1, lastScore: 90 },
      { songId: 1, fromBar: 3, toBar: 4, title: 'A', interval: 1, due: NOW - 5, lastScore: 90 },
      { songId: 2, fromBar: 1, toBar: 2, title: 'B', interval: 3, due: NOW, lastScore: 90 },
    ];
    expect(dueItems(items, NOW).map((i) => i.due)).toEqual([NOW - 5, NOW]);
  });
});

describe('syncReviews', () => {
  it('rebuilds the list in date order whatever the input order', () => {
    const attempts = [
      attempt(90, NOW + 2 * DAY),
      attempt(90, NOW),
      attempt(90, NOW + DAY),
      attempt(95, NOW + 3 * DAY, { songId: null }),
    ];
    const items = syncReviews(attempts, new Map([[1, 'Canción']]));
    expect(items).toHaveLength(1);
    expect(items[0].interval).toBe(7);
    expect(items[0].title).toBe('Canción');
    expect(items[0].due).toBe(NOW + 2 * DAY + 7 * DAY);
  });

  it('returns an empty list for an empty history', () => {
    expect(syncReviews([], new Map())).toEqual([]);
  });
});
