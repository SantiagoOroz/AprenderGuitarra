import type { MicCapture } from '../../audio/mic';
import { FRAME_SIZE } from '../../audio/mic';
import { chromaFromSamples } from '../../dsp/chroma';
import { ALL_CHORDS, PHASE1_CHORDS, type ChordName } from '../../music/chords';
import { isRealStrum } from '../../music/strum';
import { verifyChord, weakDistinctHint } from '../../music/verify';
import { getSettings } from '../../settings';
import { getLatencyMs, readJSON, writeJSON } from '../../storage';
import { el, type AppContext } from '../shared';
import { formatSeconds, requireMic, type TrainerHandle } from './common';

const KEY = 'ag.chordChanges';
const SESSION_S = 60;
const COUNTDOWN_S = 3;
const TICK_MS = 100;
/** Chroma is averaged over frames whose centre lies 150-400 ms after the (corrected) onset. */
const WINDOW_START_S = 0.15;
const WINDOW_END_S = 0.4;
/** Pre-onset frames kept for the attack check, and how long before the onset they must end. */
const PRE_FRAMES = 4;
const PRE_MARGIN_S = 0.05;
const HISTORY_MAX = 200;
const HINT = 'Objetivo típico: 30+ cambios por minuto';

interface HistoryEntry {
  date: string;
  pair: string;
  count: number;
}

interface ChordStore {
  history: HistoryEntry[];
  /** Best count per pair, stored under the pair key (e.g. "Am-C"). */
  [pair: string]: unknown;
}

function loadStore(): ChordStore {
  const raw = readJSON<Record<string, unknown>>(KEY, {});
  const history = Array.isArray(raw.history) ? (raw.history as HistoryEntry[]) : [];
  return { ...raw, history };
}

/** Stable key for a pair, independent of the order the two chords were chosen. */
export function pairKey(a: ChordName, b: ChordName): string {
  return [a, b].sort().join('-');
}

function bestFor(store: ChordStore, pair: string): number {
  const v = store[pair];
  return typeof v === 'number' ? v : 0;
}

function rmsOf(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

type Phase = 'idle' | 'countdown' | 'active';

export function mountChordChanges(root: HTMLElement, app: AppContext): TrainerHandle {
  const OTHER_CHORDS = ALL_CHORDS.filter((c) => !PHASE1_CHORDS.includes(c));
  let chordA: ChordName = 'Am';
  let chordB: ChordName = 'C';
  let phase: Phase = 'idle';
  let expectIdx = 0; // 0 = chord A is expected, 1 = chord B
  let count = 0;
  let countdownStart = 0;
  let activeStart = 0;
  let ticker: number | undefined;
  let busy = false;
  let unsubs: (() => void)[] = [];
  /** Latest RMS gate from the pitch analysis (noise floor based). */
  let currentGate = 0.001;
  // Onset capture state.
  let capturing = false;
  let onsetCorrected = 0;
  let recentRms: { centre: number; rms: number }[] = [];
  let preRms: number[] = [];
  let windowRms: number[] = [];
  let frames: Float64Array[] = [];

  const selA = el('select', { attrs: { 'aria-label': 'Acorde A' } });
  const selB = el('select', { attrs: { 'aria-label': 'Acorde B' } });
  for (const sel of [selA, selB]) {
    const g1 = el('optgroup', { attrs: { label: 'Fase 1' } });
    for (const c of PHASE1_CHORDS) g1.append(el('option', { text: c, attrs: { value: c } }));
    const g2 = el('optgroup', { attrs: { label: 'Otros' } });
    for (const c of OTHER_CHORDS) g2.append(el('option', { text: c, attrs: { value: c } }));
    sel.append(g1, g2);
  }
  selA.value = chordA;
  selB.value = chordB;

  const nowText = el('div', { className: 'target-note', attrs: { 'aria-live': 'polite' } });
  const nowLabel = el('div', { className: 'target-label', text: 'Toca ahora' });
  const counter = el('div', { className: 'stats', text: 'Cambios: 0' });
  const timeLeft = el('div', { className: 'stats', text: `Tiempo: ${formatSeconds(SESSION_S)}` });
  const status = el('div', { className: 'feedback', attrs: { 'aria-live': 'polite' } });
  const result = el('div', { className: 'stats' });
  const startBtn = el('button', { className: 'primary big-button', text: 'Empezar', attrs: { type: 'button' } });
  const notice = el('p', { className: 'muted', text: 'Necesita el micrófono: se activará al empezar.' });

  root.replaceChildren(
    el('h2', { text: 'Cambios de acordes (60 s)' }),
    el('p', {
      className: 'muted',
      text: 'Rasguea cada vez que cambie el acorde indicado. Cuenta solo los cambios que la app reconoce.',
    }),
    el('div', { className: 'row' }, [el('label', { text: 'Acorde A ' }), selA, el('label', { text: 'Acorde B ' }), selB]),
    el('div', { className: 'target-card' }, [nowLabel, nowText]),
    el('div', { className: 'row' }, [startBtn]),
    counter,
    timeLeft,
    status,
    result,
    notice,
  );

  function pair(): string {
    return pairKey(chordA, chordB);
  }

  function expected(): ChordName {
    return expectIdx === 0 ? chordA : chordB;
  }

  function showNow(text: string): void {
    nowText.textContent = text;
  }

  function renderIdle(): void {
    startBtn.textContent = 'Empezar';
    timeLeft.textContent = `Tiempo: ${formatSeconds(SESSION_S)}`;
    showNow(`${chordA} / ${chordB}`);
    result.textContent = `Mejor para ${pair()}: ${bestFor(loadStore(), pair())} cambios.`;
  }

  function subscribe(m: MicCapture): void {
    unsubs.push(
      m.onsets.on(onOnset),
      m.frames.on((frame) => onFrame(m, frame.samples, frame.time)),
    );
  }

  function unsubscribe(): void {
    for (const u of unsubs) u();
    unsubs = [];
  }

  function onOnset(t: number): void {
    if (phase !== 'active' || capturing) return;
    // Calibrated input latency: the onset happened earlier than it was detected.
    onsetCorrected = t - getLatencyMs() / 1000;
    preRms = recentRms.filter((f) => f.centre < onsetCorrected - PRE_MARGIN_S).map((f) => f.rms);
    frames = [];
    windowRms = [];
    capturing = true;
  }

  function onFrame(m: MicCapture, samples: Float32Array, time: number): void {
    if (phase !== 'active') return;
    const centre = time - (FRAME_SIZE - 1) / 2 / m.sampleRate;
    if (!capturing) {
      recentRms.push({ centre, rms: rmsOf(samples) });
      if (recentRms.length > PRE_FRAMES) recentRms.shift();
      return;
    }
    if (centre > onsetCorrected + WINDOW_END_S) {
      capturing = false;
      finalizeStrum();
      return;
    }
    if (centre >= onsetCorrected + WINDOW_START_S) {
      frames.push(chromaFromSamples(samples, m.sampleRate, getSettings().a4));
      windowRms.push(rmsOf(samples));
    }
  }

  function finalizeStrum(): void {
    if (frames.length === 0) return;
    const strum = isRealStrum(windowRms, preRms, currentGate);
    if (!strum.ok) {
      status.className = 'feedback';
      status.textContent = 'Eso no pareció un rasgueo. Rasguea con fuerza.';
      return;
    }
    const want = expected();
    const v = verifyChord(want, frames, { margin: getSettings().chordMargin });
    if (v.ok) {
      count++;
      expectIdx ^= 1;
      status.className = 'feedback good';
      status.textContent = `Bien: ${want}`;
      counter.textContent = `Cambios: ${count}`;
      showNow(expected());
    } else {
      status.className = 'feedback bad';
      status.textContent = v.weakDistinct ? weakDistinctHint(want, v.weakDistinct) : `Sonó ${v.scores[0].chord} (toca ${want})`;
    }
  }

  function clearTicker(): void {
    if (ticker !== undefined) window.clearInterval(ticker);
    ticker = undefined;
  }

  /** Ends the session. `completed` = 60 s ran out (result is saved); otherwise it was cancelled. */
  function end(completed: boolean): void {
    clearTicker();
    unsubscribe();
    capturing = false;
    const wasActive = phase === 'active';
    phase = 'idle';
    if (completed && wasActive) {
      const store = loadStore();
      const prev = bestFor(store, pair());
      const best = Math.max(prev, count);
      store[pair()] = best;
      store.history = [...store.history, { date: new Date().toISOString(), pair: pair(), count }].slice(-HISTORY_MAX);
      writeJSON(KEY, store);
      status.className = 'feedback';
      status.textContent = `Fin. ${count} cambios por minuto.`;
      result.textContent =
        count > prev
          ? `¡Nuevo récord para ${pair()}! Mejor: ${best} cambios. ${HINT}.`
          : `Mejor para ${pair()}: ${best} cambios. ${HINT}.`;
    } else {
      status.className = 'feedback';
      status.textContent = 'Sesión cancelada.';
      renderIdle();
    }
    timeLeft.textContent = `Tiempo: ${formatSeconds(0)}`;
    showNow('—');
    startBtn.textContent = 'Empezar';
  }

  async function start(): Promise<void> {
    if (busy || phase !== 'idle') return;
    if (chordA === chordB) {
      status.className = 'feedback bad';
      status.textContent = 'Elige dos acordes distintos.';
      return;
    }
    status.className = 'feedback';
    status.textContent = 'Activando el micrófono…';
    busy = true;
    const m = await requireMic(app);
    busy = false;
    if (!m) {
      status.className = 'feedback bad';
      status.textContent = 'No se pudo activar el micrófono.';
      return;
    }
    notice.remove();
    count = 0;
    expectIdx = 0;
    capturing = false;
    recentRms = [];
    counter.textContent = 'Cambios: 0';
    result.textContent = '';
    subscribe(m);
    phase = 'countdown';
    countdownStart = performance.now();
    startBtn.textContent = 'Parar';
    showNow(String(COUNTDOWN_S));
    status.textContent = 'Prepárate…';
    ticker = window.setInterval(tick, TICK_MS);
  }

  function tick(): void {
    const now = performance.now();
    if (phase === 'countdown') {
      const left = COUNTDOWN_S - (now - countdownStart) / 1000;
      if (left <= 0) {
        phase = 'active';
        activeStart = now;
        status.textContent = '';
        showNow(expected());
      } else {
        showNow(String(Math.ceil(left)));
      }
      return;
    }
    if (phase === 'active') {
      const remaining = SESSION_S - (now - activeStart) / 1000;
      if (remaining <= 0) {
        end(true);
        return;
      }
      timeLeft.textContent = `Tiempo: ${formatSeconds(remaining)}`;
    }
  }

  function stop(): void {
    if (phase === 'idle') return;
    end(false);
  }

  app.pitch.on((ev) => {
    currentGate = ev.gate;
  });

  selA.addEventListener('change', () => {
    chordA = selA.value as ChordName;
    if (phase === 'idle') renderIdle();
  });
  selB.addEventListener('change', () => {
    chordB = selB.value as ChordName;
    if (phase === 'idle') renderIdle();
  });
  startBtn.addEventListener('click', () => {
    if (phase === 'idle') void start();
    else stop();
  });

  renderIdle();

  return {
    stop(): void {
      stop();
    },
  };
}
