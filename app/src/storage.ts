/** localStorage wrapper. Every access is guarded: storage may be blocked or full. */

export const KEYS = {
  latency: 'ag.latencyMs',
  results: 'ag.results',
  settings: 'ag.settings',
  diagnostic: 'ag.diagnostic',
} as const;

/** Result of the Diagnóstico tab (last run). `floor` is linear RMS of the filtered input. */
export type DiagnosticResult = {
  timestamp: string;
  deviceLabel: string;
  floor: number | null;
  humHz: 50 | 60 | 'off';
  humDetected: 50 | 60 | null;
  peakRms: number | null;
  snrDb: number | null;
  sustainS: number | null;
  pitchedPct: number | null;
  verdict: 'bad' | 'warn' | 'good' | null;
  /** Open strings (1..6) accepted in step 2. */
  stringsDetected: number[];
};

export type NoteTrialResult = {
  kind: 'note';
  timestamp: string;
  string: number;
  fret: number;
  targetMidi: number;
  targetName: string;
  detectedMidi: number | null;
  detectedName: string | null;
  cents: number | null;
  ok: boolean;
  timedOut: boolean;
  reactionMs: number | null;
  /** Trap trial: the player plays a wrong note on purpose; a correct outcome is ok === false. */
  trap: boolean;
};

export type ChordTrialResult = {
  kind: 'chord';
  timestamp: string;
  target: string;
  top1: string | null;
  top3: { chord: string; score: number }[];
  expectedScore: number;
  rank: number;
  ok: boolean;
  /** Trap trial: the player plays a wrong chord on purpose; a correct outcome is ok === false. */
  trap: boolean;
};

export type TrialResult = NoteTrialResult | ChordTrialResult;

const MAX_RESULTS = 5000;

export function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeRaw(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeRaw(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function readJSON<T>(key: string, fallback: T): T {
  const raw = readRaw(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): boolean {
  return writeRaw(key, JSON.stringify(value));
}

/** Calibrated latency in ms (0 when never calibrated). */
export function getLatencyMs(): number {
  const n = Number(readRaw(KEYS.latency));
  return readRaw(KEYS.latency) !== null && Number.isFinite(n) ? n : 0;
}

export function hasCalibratedLatency(): boolean {
  const raw = readRaw(KEYS.latency);
  return raw !== null && Number.isFinite(Number(raw));
}

export function setLatencyMs(ms: number): boolean {
  return writeRaw(KEYS.latency, String(Math.round(ms * 10) / 10));
}

export function loadResults(): TrialResult[] {
  const v = readJSON<unknown>(KEYS.results, []);
  if (!Array.isArray(v)) return [];
  // Results stored before trap mode have no `trap` field: they count as ordinary trials.
  return (v as (TrialResult & { trap?: boolean })[]).map((r) => ({ ...r, trap: r.trap === true }));
}

/** Appends one result (keeps the most recent MAX_RESULTS). Returns false if not persisted. */
export function appendResult(result: TrialResult): boolean {
  const all = loadResults();
  all.push(result);
  const trimmed = all.length > MAX_RESULTS ? all.slice(all.length - MAX_RESULTS) : all;
  return writeJSON(KEYS.results, trimmed);
}

export function clearResults(): void {
  removeRaw(KEYS.results);
}

export function loadDiagnostic(): DiagnosticResult | null {
  const v = readJSON<unknown>(KEYS.diagnostic, null);
  return v !== null && typeof v === 'object' ? (v as DiagnosticResult) : null;
}

export function saveDiagnostic(d: DiagnosticResult): boolean {
  return writeJSON(KEYS.diagnostic, d);
}
