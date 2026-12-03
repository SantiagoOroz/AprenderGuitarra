import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import {
  barStartMs,
  beatGrid,
  buildTempoMap,
  extractEvents,
  msToTick,
  tickToMs,
} from '../src/practice/expected';

/** alphaTex fret.string uses guitar numbering (1 = high e ... 6 = low E). */
const load = (tex: string) => alphaTab.importer.ScoreLoader.loadAlphaTex(tex, new alphaTab.Settings());

/*
 * Bars at 120 BPM (quarter = 500 ms):
 *   bar 0 (0 ms):    open low E, A, D, G quarters
 *   bar 1 (2000 ms): rest, C-major chord (quarter), E/B chord (half)
 *   bar 2 (4000 ms): eighth 0.5 then 2.5 (plain notes), rest, rest
 *   bar 3 (6000 ms): tempo changes to 60 BPM (quarter = 1000 ms), four low E quarters
 */
const MIXED = [
  '\\tempo 120',
  '.',
  '0.6.4 0.5.4 0.4.4 0.3.4 |',
  'r.4 (0.1 1.2 0.3).4 (0.6 2.5).2 |',
  '0.5.8 2.5.8 r.4 r.2 |',
  '\\tempo 60',
  '0.6.4 0.6.4 0.6.4 0.6.4 |',
].join('\n');

describe('extractEvents', () => {
  const score = load(MIXED);
  const events = extractEvents(score, 0);

  it('returns one event per attacked beat (rests skipped), in bar order', () => {
    expect(events.length).toBe(12);
    expect(events.map((e) => e.index)).toEqual([...Array(12).keys()]);
    expect(events.map((e) => e.masterBarIndex)).toEqual([0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 3, 3]);
  });

  it('maps pitches from realValue (low E open = 40)', () => {
    expect(events[0].pitches).toEqual([40]);
    expect(events[1].pitches).toEqual([45]);
    expect(events[2].pitches).toEqual([50]);
    expect(events[3].pitches).toEqual([55]);
    expect(events[8].pitches).toEqual([40]);
  });

  it('converts alphaTab string numbers to guitar numbering (1 = high e, 6 = low E)', () => {
    expect(events[0].positions).toEqual([{ string: 6, fret: 0 }]);
    expect(events[1].positions).toEqual([{ string: 5, fret: 0 }]);
    // chord 0.1 1.2 0.3: G3 open (string 3), B3 fret 1 (string 2), E4 open (string 1)
    expect(events[4].positions).toEqual([
      { string: 3, fret: 0 },
      { string: 2, fret: 1 },
      { string: 1, fret: 0 },
    ]);
    expect(events[7].positions).toEqual([{ string: 5, fret: 2 }]);
  });

  it('detects chords by distinct pitch classes', () => {
    expect(events[0].kind).toBe('note');
    expect(events[4].kind).toBe('chord');
    expect(events[4].pitches).toEqual([55, 60, 64]);
    expect(events[4].pitchClasses).toEqual([0, 4, 7]);
    expect(events[5].kind).toBe('chord');
    expect(events[5].pitchClasses).toEqual([4, 11]);
  });

  it('tracks timing through the tempo change at bar 3 (60 BPM)', () => {
    expect(events[0].timeMs).toBeCloseTo(0, 6);
    expect(events[0].tick).toBe(0);
    expect(events[0].durationMs).toBeCloseTo(500, 6);
    expect(events[4].timeMs).toBeCloseTo(2500, 6);
    expect(events[5].timeMs).toBeCloseTo(3000, 6);
    expect(events[6].timeMs).toBeCloseTo(4000, 6);
    expect(events[7].timeMs).toBeCloseTo(4250, 6);
    expect(events[8].timeMs).toBeCloseTo(6000, 6);
    expect(events[9].timeMs).toBeCloseTo(7000, 6);
    expect(events[9].durationMs).toBeCloseTo(1000, 6);
    expect(events[11].timeMs).toBeCloseTo(9000, 6);
  });

  it('detects a hammer-on from the origin flag and a higher destination', () => {
    // alphaTex effects are not parsed by this alphaTab build, so the flags are set on the model.
    const s = load(MIXED);
    const beats = s.tracks[0].staves[0].bars[2].voices[0].beats;
    beats[0].notes[0].isHammerPullOrigin = true;
    beats[0].notes[0].hammerPullDestination = beats[1].notes[0];
    const ev = extractEvents(s, 0);
    expect(ev[6].techniques).toEqual(['hammer']);
    expect(ev[7].techniques).toEqual([]);
  });

  it('reports a pull-off when the destination is lower', () => {
    const s = load('\\tempo 120\n.\n2.5.8 0.5.8 r.4 r.2 |');
    const beats = s.tracks[0].staves[0].bars[0].voices[0].beats;
    beats[0].notes[0].isHammerPullOrigin = true;
    beats[0].notes[0].hammerPullDestination = beats[1].notes[0];
    expect(extractEvents(s, 0).map((e) => e.techniques)).toEqual([['pull'], []]);
  });
});

describe('tempo map', () => {
  const score = load(MIXED);
  const map = buildTempoMap(score);

  it('converts ticks and ms in both directions', () => {
    expect(tickToMs(map, 960)).toBeCloseTo(500, 6);
    expect(tickToMs(map, 3840)).toBeCloseTo(2000, 6);
    expect(msToTick(map, 2500)).toBeCloseTo(4800, 6);
    expect(msToTick(map, tickToMs(map, 12345))).toBeCloseTo(12345, 6);
  });

  it('gives the bar start times including the tempo change', () => {
    const starts = barStartMs(score, map);
    expect(starts.length).toBe(4);
    expect(starts[0]).toBeCloseTo(0, 6);
    expect(starts[1]).toBeCloseTo(2000, 6);
    expect(starts[2]).toBeCloseTo(4000, 6);
    expect(starts[3]).toBeCloseTo(6000, 6);
  });
});

describe('beatGrid', () => {
  it('has four beats per bar in 4/4, with the downbeat flagged', () => {
    const grid = beatGrid(load('\\tempo 120\n.\n0.6.4 0.6.4 0.6.4 0.6.4 |\n0.6.4 0.6.4 0.6.4 0.6.4 |'));
    expect(grid.length).toBe(8);
    const downbeats = grid.filter((g) => g.downbeat).map((g) => g.timeMs);
    expect(downbeats.length).toBe(2);
    expect(downbeats[0]).toBeCloseTo(0, 6);
    expect(downbeats[1]).toBeCloseTo(2000, 6);
    expect(grid[1].timeMs).toBeCloseTo(500, 6);
  });

  it('uses dotted-quarter beats in 6/8 (two beats per bar)', () => {
    const grid = beatGrid(load('\\tempo 120\n\\ts 6 8\n.\n0.6.8 0.6.8 0.6.8 0.6.8 0.6.8 0.6.8 |'));
    expect(grid.length).toBe(2);
    expect(grid[0]).toEqual({ timeMs: 0, downbeat: true });
    expect(grid[1].timeMs).toBeCloseTo(750, 6);
    expect(grid[1].downbeat).toBe(false);
  });
});
