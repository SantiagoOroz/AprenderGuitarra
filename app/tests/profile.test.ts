import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { songProfile, difficultyOf } from '../src/practice/profile';

const HEADER = (tempo: number) => String.raw`\title "Perfil"
\tempo ${tempo}
\tuning (E4 B3 G3 D3 A2 E2)
\ts (4 4)
.
`;

function scoreOf(tex: string, tempo = 120): alphaTab.model.Score {
  return alphaTab.importer.ScoreLoader.loadAlphaTex(HEADER(tempo) + tex);
}

describe('songProfile', () => {
  it('counts plain notes and no techniques for a simple line', () => {
    const p = songProfile(scoreOf(':4 0.6 3.5 2.4 0.1 |'), 0);
    expect(p.notes).toBe(4);
    expect(p.chords).toBe(0);
    expect(p.tempoBpm).toBe(120);
    expect(p.usesBarre).toBe(false);
    expect(Object.values(p.techniques).every((n) => n === 0)).toBe(true);
    expect(Object.keys(p.techniques).sort()).toEqual(
      ['bend', 'deadNote', 'hammer', 'harmonic', 'letRing', 'palmMute', 'pull', 'slide', 'tap', 'vibrato'],
    );
    expect(p.summary).not.toContain('Tiene cejillas');
    expect(p.summary.some((l) => l.startsWith('Usa:'))).toBe(false);
  });

  it('counts chords as beats with two or more notes', () => {
    const p = songProfile(scoreOf(':4 (0.6 2.5 2.4 1.3 0.2 0.1) 0.6 |'), 0);
    expect(p.chords).toBe(1);
    expect(p.notes).toBe(7);
  });

  it('counts each technique once per note', () => {
    const tex = [
      ':8 3.6{h} 5.6 3.4{v} 2.3{pm} 0.1{x} 1.1{lr} |', // hammer 1, vibrato 1, palm mute 1, dead 1, let ring 1
      ':8 3.6{sl} 5.6 2.2{b (0 4 2 0)} 1.3{nh} 0.5 0.6 |', // slide 1, bend 1, harmonic 1
      ':8 0.6{tt} 0.5 |', // tap 1 (beat level)
      ':8 4.5{h} 2.5 |', // pull 1 (hammer origin at fret 4 to a lower fret 2, both on string 5)
    ].join('\n');
    const p = songProfile(scoreOf(tex), 0);
    expect(p.techniques.hammer).toBe(1);
    expect(p.techniques.pull).toBe(1);
    expect(p.techniques.vibrato).toBe(1);
    expect(p.techniques.palmMute).toBe(1);
    expect(p.techniques.deadNote).toBe(1);
    expect(p.techniques.letRing).toBe(1);
    expect(p.techniques.slide).toBe(1);
    expect(p.techniques.bend).toBe(1);
    expect(p.techniques.harmonic).toBe(1);
    expect(p.techniques.tap).toBe(1);
    expect(p.summary[0]).toMatch(/^Usa: /);
    expect(p.summary[0]).toContain('hammer-on (1)');
    expect(p.summary[0]).toContain('bends (1)');
  });

  it('measures the densest two-second window in notes per second', () => {
    // 60 BPM, eighth notes: 0.5 s apart. Window [0, 2) holds 4 onsets -> 2 notes per second.
    const p = songProfile(scoreOf(':8 0.6 0.6 0.6 0.6 0.6 0.6 0.6 0.6 |', 60), 0);
    expect(p.maxNotesPerSecond).toBeCloseTo(2, 9);
    expect(p.summary).toContain('Hasta 2.0 notas por segundo');
  });

  it('detects a barre chord but not an open chord', () => {
    // F barre shape: lowest-sounding note (low E) on fret 1 with another note on fret 1.
    const barre = songProfile(scoreOf(':4 (1.6 3.5 3.4 2.3 1.2 1.1) |'), 0);
    expect(barre.usesBarre).toBe(true);
    expect(barre.summary).toContain('Tiene cejillas');

    // Open A (x02220) and open E: several notes on fret 2 but no barre.
    const openA = songProfile(scoreOf(':4 (0.5 2.4 2.3 2.2 0.1) |'), 0);
    const openE = songProfile(scoreOf(':4 (0.6 2.5 2.4 1.3 0.2 0.1) |'), 0);
    expect(openA.usesBarre).toBe(false);
    expect(openE.usesBarre).toBe(false);
  });

  it('uses the score tempo in the summary and in difficulty', () => {
    const slow = songProfile(scoreOf(':4 0.6 0.5 |', 60), 0);
    const fast = songProfile(scoreOf(':4 0.6 0.5 |', 200), 0);
    expect(slow.tempoBpm).toBe(60);
    expect(fast.tempoBpm).toBe(200);
    expect(fast.difficulty).toBeGreaterThanOrEqual(slow.difficulty);
    expect(fast.summary).toContain('Tempo 200 BPM');
  });

  it('keeps difficulty within 1..10', () => {
    const p = songProfile(scoreOf(':4 0.6 0.5 |'), 0);
    expect(p.difficulty).toBeGreaterThanOrEqual(1);
    expect(p.difficulty).toBeLessThanOrEqual(10);
    expect(difficultyOf({ maxNotesPerSecond: 50, techniqueTotal: 100, notes: 100, chords: 100, beats: 100, usesBarre: true, tempoBpm: 300 })).toBe(10);
    expect(difficultyOf({ maxNotesPerSecond: 0, techniqueTotal: 0, notes: 10, chords: 0, beats: 10, usesBarre: false, tempoBpm: 40 })).toBe(1);
  });

  it('throws for a track index that does not exist', () => {
    expect(() => songProfile(scoreOf(':4 0.6 |'), 3)).toThrow(RangeError);
  });
});
