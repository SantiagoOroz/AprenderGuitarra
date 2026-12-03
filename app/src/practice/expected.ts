/*
 * Expected events extracted from an alphaTab score (the tab is the ground truth).
 *
 * Time axes:
 * - "ticks": alphaTab MIDI ticks, 960 per quarter note.
 * - "song ms": milliseconds at 100 % speed, derived from the tempo map below.
 */
import * as alphaTab from '@coderline/alphatab';
import type { ExpectedEvent, Technique } from '../core/contracts';
import { pitchClass } from '../music/notes';

/** alphaTab MIDI ticks per quarter note (alphaTab MidiUtils.QuarterTime). */
export const TICKS_PER_QUARTER = 960;

export interface TempoSegment {
  /** Tick where this tempo starts. */
  tick: number;
  /** Song ms at `tick`. */
  ms: number;
  bpm: number;
}

/** Piecewise-linear tick <-> ms mapping. Tempo changes are steps (gradual ramps are not interpolated). */
export interface TempoMap {
  segments: TempoSegment[];
}

function msPerTick(bpm: number): number {
  return 60000 / (bpm * TICKS_PER_QUARTER);
}

/** Tick length of one full bar of a master bar's time signature. */
function barLengthTicks(mb: alphaTab.model.MasterBar): number {
  return (mb.timeSignatureNumerator * TICKS_PER_QUARTER * 4) / mb.timeSignatureDenominator;
}

/**
 * Timeline start (ticks) of every master bar. Uses alphaTab's `MasterBar.start`, which already
 * accounts for pick-up bars. Falls back to accumulating full bar lengths if it is missing.
 */
export function masterBarStartTicks(score: alphaTab.model.Score): number[] {
  const starts: number[] = [];
  let cumulative = 0;
  for (const mb of score.masterBars) {
    const s = Number.isFinite(mb.start) ? mb.start : cumulative;
    starts.push(s);
    cumulative = s + barLengthTicks(mb);
  }
  return starts;
}

/**
 * Builds the tempo map from score.tempo (at tick 0) and every master bar's tempo automations.
 * An automation's `ratioPosition` is relative to the full duration of the bar's time signature.
 * When two tempo points share a tick, the later one wins.
 */
export function buildTempoMap(score: alphaTab.model.Score): TempoMap {
  const starts = masterBarStartTicks(score);
  const points: { tick: number; bpm: number }[] = [{ tick: 0, bpm: score.tempo }];
  score.masterBars.forEach((mb, i) => {
    for (const a of mb.tempoAutomations) {
      if (!(a.value > 0)) continue;
      points.push({ tick: starts[i] + a.ratioPosition * barLengthTicks(mb), bpm: a.value });
    }
  });

  // Stable sort keeps insertion order for equal ticks; the last point at a tick wins.
  points.sort((a, b) => a.tick - b.tick);
  const unique: { tick: number; bpm: number }[] = [];
  for (const p of points) {
    if (unique.length > 0 && unique[unique.length - 1].tick === p.tick) {
      unique[unique.length - 1] = p;
    } else {
      unique.push(p);
    }
  }

  const segments: TempoSegment[] = [];
  let ms = 0;
  for (let k = 0; k < unique.length; k++) {
    const p = unique[k];
    if (k > 0) {
      const prev = segments[k - 1];
      ms = prev.ms + (p.tick - prev.tick) * msPerTick(prev.bpm);
    }
    segments.push({ tick: p.tick, ms, bpm: p.bpm });
  }
  return { segments };
}

/** Index of the last segment whose `key` is <= `value` (0 when value is before all of them). */
function segmentIndex(segments: TempoSegment[], value: number, key: 'tick' | 'ms'): number {
  let lo = 0;
  let hi = segments.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid][key] <= value) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Song ms of a tick. */
export function tickToMs(map: TempoMap, tick: number): number {
  const segs = map.segments;
  const s = segs[segmentIndex(segs, tick, 'tick')];
  return s.ms + (tick - s.tick) * msPerTick(s.bpm);
}

/** Tick of a song ms (inverse of tickToMs). */
export function msToTick(map: TempoMap, ms: number): number {
  const segs = map.segments;
  const s = segs[segmentIndex(segs, ms, 'ms')];
  return s.tick + (ms - s.ms) / msPerTick(s.bpm);
}

/** Song ms at which each master bar starts. */
export function barStartMs(score: alphaTab.model.Score, map: TempoMap = buildTempoMap(score)): number[] {
  return masterBarStartTicks(score).map((t) => tickToMs(map, t));
}

export interface BeatGridEntry {
  timeMs: number;
  downbeat: boolean;
}

/**
 * Metronome beat length and count per bar. Compound meters (x/8 with numerator 6, 9, 12, ...)
 * are counted in dotted-quarter beats; other meters use one beat per denominator unit.
 */
export function beatLayout(numerator: number, denominator: number): { beats: number; beatTicks: number } {
  if (denominator === 8 && numerator >= 6 && numerator % 3 === 0) {
    return { beats: numerator / 3, beatTicks: 3 * (TICKS_PER_QUARTER / 2) };
  }
  return { beats: numerator, beatTicks: (TICKS_PER_QUARTER * 4) / denominator };
}

/** One entry per metronome beat of every master bar, in linear order (song ms). */
export function beatGrid(score: alphaTab.model.Score): BeatGridEntry[] {
  const map = buildTempoMap(score);
  const starts = masterBarStartTicks(score);
  const grid: BeatGridEntry[] = [];
  score.masterBars.forEach((mb, i) => {
    const { beats, beatTicks } = beatLayout(mb.timeSignatureNumerator, mb.timeSignatureDenominator);
    for (let k = 0; k < beats; k++) {
      grid.push({ timeMs: tickToMs(map, starts[i] + k * beatTicks), downbeat: k === 0 });
    }
  });
  return grid;
}

/** Guitar numbering (1 = high e ... 6 = low E) from alphaTab's string number (1 = lowest string). */
function guitarString(score: alphaTab.model.Score, trackIndex: number, alphaString: number): number {
  const stringCount = score.tracks[trackIndex].staves[0].tuning.length;
  return stringCount + 1 - alphaString;
}

/** Techniques present on the notes of one beat. */
function beatTechniques(beat: alphaTab.model.Beat): Technique[] {
  const out = new Set<Technique>();
  const sm = alphaTab.model;
  if (beat.tap) out.add('tap');
  if (beat.isLetRing) out.add('letRing');
  for (const n of beat.notes) {
    if (n.isHammerPullOrigin) {
      const dest = n.hammerPullDestination;
      // Hammer-on goes to a higher note, pull-off to a lower one.
      out.add(dest && dest.realValue < n.realValue ? 'pull' : 'hammer');
    }
    if (n.slideInType !== sm.SlideInType.None || n.slideOutType !== sm.SlideOutType.None) out.add('slide');
    if (n.hasBend) out.add('bend');
    if (n.vibrato !== sm.VibratoType.None) out.add('vibrato');
    if (n.isPalmMute) out.add('palmMute');
    if (n.isDead) out.add('deadNote');
    if (n.harmonicType !== sm.HarmonicType.None) out.add('harmonic');
    if (n.isLeftHandTapped) out.add('tap');
    if (n.isLetRing) out.add('letRing');
  }
  return [...out];
}

/**
 * Expected events of one track: staff 0, voice 0 of every master bar, in linear order.
 * Repeats are IGNORED: the list follows the written bars once, so a repeated section is not
 * expected a second time. Rests, empty beats, beats made only of tie continuations and beats
 * made only of dead notes are skipped. Dead notes and tie continuations do not contribute pitches.
 */
export function extractEvents(score: alphaTab.model.Score, trackIndex: number): ExpectedEvent[] {
  const track = score.tracks[trackIndex];
  if (!track) throw new Error(`extractEvents: no track at index ${trackIndex}`);
  const staff = track.staves[0];
  const map = buildTempoMap(score);
  const events: ExpectedEvent[] = [];

  score.masterBars.forEach((_mb, masterBarIndex) => {
    const voice = staff.bars[masterBarIndex]?.voices[0];
    if (!voice) return;
    for (const beat of voice.beats) {
      if (beat.isEmpty || beat.isRest) continue;
      const attacks = beat.notes.filter((n) => !n.isTieDestination && !n.isDead);
      if (attacks.length === 0) continue;

      const pitches = [...new Set(attacks.map((n) => n.realValue))].sort((a, b) => a - b);
      const pitchClasses = [...new Set(pitches.map((p) => pitchClass(p)))].sort((a, b) => a - b);
      const tick = beat.absolutePlaybackStart;
      const timeMs = tickToMs(map, tick);

      events.push({
        index: events.length,
        masterBarIndex,
        beatId: beat.id,
        tick,
        timeMs,
        durationMs: tickToMs(map, tick + beat.playbackDuration) - timeMs,
        pitches,
        positions: [...attacks]
          .sort((a, b) => a.realValue - b.realValue)
          .map((n) => ({ string: guitarString(score, trackIndex, n.string), fret: n.fret })),
        kind: pitchClasses.length >= 2 ? 'chord' : 'note',
        pitchClasses,
        techniques: beatTechniques(beat),
      });
    }
  });
  return events;
}
