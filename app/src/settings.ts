import { KEYS, readJSON, writeJSON } from './storage';
import type { HumHz } from './dsp/filters';

export type GateMode = 'auto' | 'manual';

export interface Settings {
  /** Reference pitch for A4 in Hz. */
  a4: number;
  /** Tolerance for note verification, in cents. */
  toleranceCents: number;
  /** Manual RMS gate (used when gateMode is 'manual'). */
  rmsThreshold: number;
  /** 'auto': gate from the measured noise floor. 'manual': use rmsThreshold. */
  gateMode: GateMode;
  /** Minimum clarity (0..1) of a pitch reading, gated by PitchTracker. */
  clarityThreshold: number;
  /** Chord verification margin (cosine similarity units). */
  chordMargin: number;
  /** Note test: go to the next target automatically after a result. */
  autoAdvance: boolean;
  /** Microphone deviceId; '' = system default. */
  deviceId: string;
  /** Mains hum to notch out. */
  humHz: HumHz;
}

export const DEFAULT_SETTINGS: Settings = {
  a4: 440,
  toleranceCents: 40,
  rmsThreshold: 0.01,
  gateMode: 'auto',
  clarityThreshold: 0.9,
  chordMargin: 0.05,
  autoAdvance: true,
  deviceId: '',
  humHz: 50,
};

type NumericKey = 'a4' | 'toleranceCents' | 'rmsThreshold' | 'clarityThreshold' | 'chordMargin';

const RANGES: Record<NumericKey, [number, number]> = {
  a4: [400, 480],
  toleranceCents: [5, 100],
  rmsThreshold: [0.001, 0.2],
  clarityThreshold: [0.7, 0.99],
  chordMargin: [0, 0.5],
};

function clamp(v: number, [lo, hi]: [number, number], fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(hi, Math.max(lo, v));
}

function sanitize(raw: Partial<Settings>): Settings {
  return {
    a4: clamp(Number(raw.a4), RANGES.a4, DEFAULT_SETTINGS.a4),
    toleranceCents: clamp(Number(raw.toleranceCents), RANGES.toleranceCents, DEFAULT_SETTINGS.toleranceCents),
    rmsThreshold: clamp(Number(raw.rmsThreshold), RANGES.rmsThreshold, DEFAULT_SETTINGS.rmsThreshold),
    gateMode: raw.gateMode === 'manual' || raw.gateMode === 'auto' ? raw.gateMode : DEFAULT_SETTINGS.gateMode,
    clarityThreshold: clamp(Number(raw.clarityThreshold), RANGES.clarityThreshold, DEFAULT_SETTINGS.clarityThreshold),
    chordMargin: clamp(Number(raw.chordMargin), RANGES.chordMargin, DEFAULT_SETTINGS.chordMargin),
    autoAdvance: typeof raw.autoAdvance === 'boolean' ? raw.autoAdvance : DEFAULT_SETTINGS.autoAdvance,
    deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : DEFAULT_SETTINGS.deviceId,
    humHz: raw.humHz === 50 || raw.humHz === 60 || raw.humHz === 'off' ? raw.humHz : DEFAULT_SETTINGS.humHz,
  };
}

let current: Settings = sanitize(readJSON<Partial<Settings>>(KEYS.settings, {}));
const listeners = new Set<(s: Settings) => void>();

export function getSettings(): Settings {
  return current;
}

/** Applies a patch, validates ranges, persists, and notifies listeners. */
export function updateSettings(patch: Partial<Settings>): Settings {
  current = sanitize({ ...current, ...patch });
  writeJSON(KEYS.settings, current);
  for (const l of listeners) l(current);
  return current;
}

export function resetSettings(): Settings {
  return updateSettings(DEFAULT_SETTINGS);
}

export function onSettingsChange(listener: (s: Settings) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
