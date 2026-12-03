import { describe, expect, it } from 'vitest';
import { analyzeChord, analyzeNote, classifyTrial } from '../src/practice/oracle';
import { CHORD_VOICINGS, type ChordName } from '../src/music/chords';
import { midiToFreq, OPEN_STRING_MIDI, type StringNumber } from '../src/music/notes';
import { clopperPearsonUpper, trialsStillNeeded } from '../src/dsp/stats';
import { encodeWav16 } from '../src/audio/wavEncode';
import { ClipBuffer } from '../src/audio/clipBuffer';
import { crc32, makeZip } from '../src/export/zipStore';
import { addInto, harmonicTone, makeRng } from './synth';
import { parseWav16 } from './wav';

const SR = 48000;
const STR: StringNumber[] = [6, 5, 4, 3, 2, 1];

/** 1.5 s of `before` (decaying) then a strum of `chord` (optionally with some strings muted). */
function clip(chord: ChordName, opts: { mute?: number[]; before?: ChordName; noise?: number } = {}): { c: Float32Array; onset: number } {
  const onset = Math.round(1.5 * SR);
  const c = new Float32Array(onset + 2 * SR);
  const rng = makeRng(7);
  if (opts.before) {
    CHORD_VOICINGS[opts.before].forEach((f, i) => {
      if (f === null) return;
      addInto(c, harmonicTone(midiToFreq(OPEN_STRING_MIDI[STR[i]] + f), SR, c.length, { amp: 0.15, harmonics: 5, tau: 0.6 }));
    });
  }
  CHORD_VOICINGS[chord].forEach((f, i) => {
    if (f === null || opts.mute?.includes(i)) return;
    const t = harmonicTone(midiToFreq(OPEN_STRING_MIDI[STR[i]] + f), SR, 2 * SR, { amp: 0.15, harmonics: 5, tau: 0.8 });
    addInto(c, t, onset + Math.round(i * 0.012 * SR));
  });
  for (let i = 0; i < c.length; i++) c[i] += (opts.noise ?? 0.002) * rng();
  return { c, onset };
}

describe('oracle', () => {
  it.each(['E', 'Em', 'A', 'Am', 'D', 'Dm', 'C', 'G'] as ChordName[])('says %s is good when all strings sound', (name) => {
    const { c, onset } = clip(name);
    const r = analyzeChord(c, SR, onset, name, null);
    expect(r.missing, name).toEqual([]);
    expect(r.good, name).toBe(true);
  });

  it('finds the muted string', () => {
    const { c, onset } = clip('G', { mute: [0, 1] });
    const r = analyzeChord(c, SR, onset, 'G', null);
    expect(r.good).toBe(false);
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it('says E is not there when Em... is played instead of E (G# missing)', () => {
    const { c, onset } = clip('Em');
    expect(analyzeChord(c, SR, onset, 'E', null).good).toBe(false);
  });

  it('sees the fresh attack over a decaying previous chord', () => {
    const { c, onset } = clip('Am', { before: 'E' });
    const r = analyzeChord(c, SR, onset, 'Am', 'E');
    expect(r.good).toBe(true);
    expect(r.attackRatio).toBeGreaterThan(2);
  });

  it('notes: good for the target, bad for the neighbour semitone', () => {
    const n = 40 + 5; // A2
    const mk = (midi: number): Float32Array => {
      const c = new Float32Array(3 * SR);
      addInto(c, harmonicTone(midiToFreq(midi), SR, 2 * SR, { amp: 0.3, harmonics: 4, tau: 1 }), SR);
      return c;
    };
    const good = analyzeNote(mk(n), SR, SR, n);
    expect(good.good).toBe(true);
    expect(Math.abs(good.cents ?? 99)).toBeLessThan(5);
    expect(analyzeNote(mk(n + 1), SR, SR, n).good).toBe(false);
  });

  it('notes: a low string whose octave is louder than the fundamental is still the target', () => {
    const n = 40; // E2
    const c = new Float32Array(3 * SR);
    addInto(c, harmonicTone(midiToFreq(n), SR, 2 * SR, { amp: 0.05, harmonics: 1, tau: 1 }), SR);
    addInto(c, harmonicTone(midiToFreq(n + 12), SR, 2 * SR, { amp: 0.3, harmonics: 3, tau: 1 }), SR);
    const r = analyzeNote(c, SR, SR, n);
    expect(r.dominantMidi).toBe(n + 12);
    expect(r.good).toBe(true);
  });
});

describe('classifyTrial', () => {
  const base = { appTop1: 'G', expected: 'C', prev: 'G', category: 'transicion' as const, attackRatio: 3, selfLabel: null };
  it('covers the table', () => {
    expect(classifyTrial({ ...base, appOk: true, good: true })).toBe('correct');
    expect(classifyTrial({ ...base, appOk: true, good: false })).toBe('app_fp');
    expect(classifyTrial({ ...base, appOk: false, good: true })).toBe('app_carry');
    expect(classifyTrial({ ...base, appOk: false, good: true, appTop1: 'Am' })).toBe('app_fn');
    expect(classifyTrial({ ...base, appOk: false, good: false })).toBe('user');
    expect(classifyTrial({ ...base, appOk: false, good: false, category: 'trampa' })).toBe('correct');
    expect(classifyTrial({ ...base, appOk: false, good: null })).toBe('ambiguous');
    expect(classifyTrial({ ...base, appOk: false, good: null, selfLabel: 'bien', appTop1: 'Am' })).toBe('app_fn');
  });
});

describe('stats', () => {
  it('matches the Clopper-Pearson table (95 % upper bounds)', () => {
    expect(clopperPearsonUpper(0, 29)).toBeLessThan(0.1);
    expect(clopperPearsonUpper(0, 28)).toBeGreaterThan(0.1);
    expect(clopperPearsonUpper(1, 46)).toBeLessThan(0.1);
    expect(clopperPearsonUpper(1, 45)).toBeGreaterThan(0.1);
    expect(clopperPearsonUpper(0, 14)).toBeLessThan(0.2);
    expect(trialsStillNeeded(0, 10, 0.1)).toBe(19);
  });
});

describe('export helpers', () => {
  it('encodes a WAV that parses back', () => {
    const x = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const w = parseWav16(Buffer.from(encodeWav16(x, SR)));
    expect(w.sampleRate).toBe(SR);
    expect(w.samples.length).toBe(5);
    expect(w.samples[1]).toBeCloseTo(0.5, 3);
  });
  it('cuts a clip from the buffer by time', () => {
    const b = new ClipBuffer(1000, 10);
    for (let k = 0; k < 5; k++) b.push({ samples: new Float32Array(1000).fill(k), time: k });
    const { samples, start } = b.extract(1.5, 3.25);
    expect(start).toBeCloseTo(1.5, 3);
    expect(samples.length).toBe(1750);
    expect(samples[0]).toBe(1);
    expect(samples[samples.length - 1]).toBe(3);
  });
  it('computes CRC32 and builds a zip with the right size', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const z = makeZip([{ name: 'a.txt', data: new Uint8Array([1, 2, 3]) }]);
    expect(z.length).toBe(30 + 5 + 3 + 46 + 5 + 22);
    expect(new DataView(z.buffer).getUint32(0, true)).toBe(0x04034b50);
  });
});

import { buildPlan, MODES } from '../src/practice/protocol';
describe('protocol plan', () => {
  it('has the right count per category and balanced chords', () => {
    for (const mode of ['rapida', 'completa'] as const) {
      const r = makeRng(3);
      const plan = buildPlan(mode, () => (r() + 1) / 2);
      for (const [cat, n] of Object.entries(MODES[mode].counts)) {
        expect(plan.filter((p) => p.category === cat).length).toBe(n);
      }
    }
    const plan = buildPlan('rapida');
    const iso = plan.filter((p) => p.category === 'acorde');
    for (const c of ['E', 'Em', 'A', 'Am', 'D', 'Dm', 'C', 'G']) expect(iso.filter((p) => p.expected === c).length).toBe(3);
    expect(plan.filter((p) => p.category === 'trampa').every((p) => p.played && p.played !== p.expected)).toBe(true);
    expect(plan.filter((p) => p.category === 'transicion').every((p) => p.prev && p.prev !== p.expected)).toBe(true);
  });
});
