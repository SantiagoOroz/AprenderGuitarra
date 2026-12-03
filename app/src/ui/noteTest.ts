import type { MicCapture } from '../audio/mic';
import type { PitchReading } from '../dsp/pitch';
import { fretToMidi, midiToName, openStringName, type StringNumber } from '../music/notes';
import { verifyNote } from '../music/verify';
import { getSettings, onSettingsChange, updateSettings } from '../settings';
import { appendResult, getLatencyMs, loadResults, type NoteTrialResult } from '../storage';
import { el, percentText, randomInt, signed, type AppContext } from './shared';

const TIMEOUT_S = 10;
/** Readings in the first moments after the target appears are ignored (ringing previous note). */
const SETTLE_S = 0.25;
const AUTO_ADVANCE_MS = 1200;
const PROTOCOL_TRIALS = 30;
const TRAP_TARGET = 0.9;

interface Target {
  string: StringNumber;
  fret: number;
  midi: number;
  name: string;
}

function newTarget(): Target {
  const string = randomInt(1, 6) as StringNumber;
  const fret = randomInt(0, 5);
  const midi = fretToMidi(string, fret);
  return { string, fret, midi, name: midiToName(midi) };
}

export function mountNoteTest(root: HTMLElement, app: AppContext): void {
  let mic: MicCapture | null = null;
  let target = newTarget();
  let listening = false;
  let trialStart = 0;
  let readings: (PitchReading | null)[] = [];
  let advanceTimer: number | undefined;
  /** Checkbox state: applies to the next trial that starts. */
  let trapMode = false;
  /** Mode of the trial in progress. */
  let trapTrial = false;

  const results = loadResults().filter((r): r is NoteTrialResult => r.kind === 'note');

  const targetLabel = el('div', { className: 'target-label' });
  const targetNote = el('div', { className: 'target-note' });
  const trapHint = el('div', { className: 'muted' });
  const feedback = el('div', { className: 'feedback', attrs: { 'aria-live': 'polite' } });
  const stats = el('div', { className: 'stats' });
  const trapStats = el('div', { className: 'stats' });
  const nextBtn = el('button', { text: 'Siguiente', attrs: { type: 'button' } });
  nextBtn.disabled = true;
  const auto = el('input', { attrs: { type: 'checkbox', id: 'auto-notes' } });
  auto.checked = getSettings().autoAdvance;
  auto.addEventListener('change', () => updateSettings({ autoAdvance: auto.checked }));
  onSettingsChange((s) => {
    auto.checked = s.autoAdvance;
  });
  const trap = el('input', { attrs: { type: 'checkbox', id: 'trap-notes' } });
  trap.addEventListener('change', () => {
    trapMode = trap.checked;
    if (mic) startTrial();
    else {
      trapTrial = trapMode;
      showTarget();
    }
  });
  const notice = el('p', { className: 'muted', text: 'Activa el micrófono para empezar.' });

  root.replaceChildren(
    el('h2', { text: 'Prueba de notas' }),
    el('p', {
      className: 'muted',
      text: `Toca la cuerda y el traste indicados. Acierto = 3 lecturas seguidas dentro de la tolerancia de Ajustes. Límite ${TIMEOUT_S} s.`,
    }),
    el('div', { className: 'target-card' }, [targetLabel, targetNote, trapHint]),
    feedback,
    el('div', { className: 'row' }, [
      nextBtn,
      el('label', { className: 'check' }, [auto, ' Avanzar automáticamente']),
      el('label', { className: 'check' }, [trap, ' Modo trampa: tocaré otra cosa a propósito']),
    ]),
    stats,
    trapStats,
    notice,
  );

  function describe(t: Target): string {
    return `Cuerda ${t.string} (${openStringName(t.string)}), traste ${t.fret}`;
  }

  /** The wrong note to play in trap mode: one semitone above, same string. */
  function trapNote(t: Target): { string: StringNumber; fret: number; name: string } {
    return { string: t.string, fret: t.fret + 1, name: midiToName(t.midi + 1) };
  }

  function renderStats(): void {
    const plain = results.filter((r) => !r.trap);
    const okCount = plain.filter((r) => r.ok).length;
    const total = plain.length;
    stats.textContent = `Aciertos: ${okCount} de ${total} (${percentText(okCount, total)}). Protocolo: ${Math.min(total, PROTOCOL_TRIALS)} / ${PROTOCOL_TRIALS} pruebas, objetivo ≥ 90 %.`;

    const traps = results.filter((r) => r.trap);
    const rejected = traps.filter((r) => !r.ok).length;
    trapStats.textContent = `Rechazo de trampas: ${rejected} de ${traps.length} (${percentText(rejected, traps.length)}). Objetivo ≥ ${Math.round(TRAP_TARGET * 100)} %.`;
  }

  function showTarget(): void {
    targetLabel.textContent = describe(target);
    targetNote.textContent = target.name;
    if (trapTrial) {
      const w = trapNote(target);
      trapHint.textContent = `Trampa: toca a propósito cuerda ${w.string}, traste ${w.fret} (${w.name}). La app debe rechazarla.`;
    } else {
      trapHint.textContent = '';
    }
    feedback.className = 'feedback';
    feedback.textContent = 'Toca la nota…';
    nextBtn.disabled = !mic;
  }

  function startTrial(): void {
    if (!mic) return;
    clearTimeout(advanceTimer);
    target = newTarget();
    trapTrial = trapMode;
    readings = [];
    trialStart = mic.context.currentTime;
    listening = true;
    showTarget();
  }

  function finish(ok: boolean, time: number): void {
    listening = false;
    const v = verifyNote(target.midi, readings, { toleranceCents: getSettings().toleranceCents });
    const latency = getLatencyMs() / 1000;
    const timedOut = !ok;
    const reactionMs = ok ? Math.max(0, (time - trialStart - latency) * 1000) : null;
    const detectedName = v.detectedMidi === null ? null : midiToName(v.detectedMidi);

    const record: NoteTrialResult = {
      kind: 'note',
      timestamp: new Date().toISOString(),
      string: target.string,
      fret: target.fret,
      targetMidi: target.midi,
      targetName: target.name,
      detectedMidi: v.detectedMidi,
      detectedName,
      cents: v.cents === null ? null : Math.round(v.cents * 10) / 10,
      ok,
      timedOut,
      reactionMs: reactionMs === null ? null : Math.round(reactionMs),
      trap: trapTrial,
    };
    results.push(record);
    if (!appendResult(record)) notice.textContent = 'No se pudo guardar el resultado (almacenamiento bloqueado).';

    if (trapTrial) {
      // In a trap trial the correct outcome is rejection.
      feedback.className = `feedback ${ok ? 'bad' : 'good'}`;
      if (ok) {
        feedback.textContent = `Falso positivo: la app lo aceptó. Esperada ${target.name}, tocaste la trampa (${signed(v.cents ?? 0)} cent)`;
      } else {
        feedback.textContent = detectedName === null
          ? `Bien: la app lo rechazó (sin detección en ${TIMEOUT_S} s). Esperada ${target.name}`
          : `Bien: la app lo rechazó. Esperada ${target.name}, detectada ${detectedName}`;
      }
    } else {
      feedback.className = `feedback ${ok ? 'good' : 'bad'}`;
      if (ok) {
        feedback.textContent = `Correcto: ${target.name} (${signed(v.cents ?? 0)} cent), ${Math.round(reactionMs ?? 0)} ms`;
      } else if (detectedName === null) {
        feedback.textContent = `Sin detección en ${TIMEOUT_S} s. Esperada: ${target.name}`;
      } else {
        feedback.textContent = `Incorrecto. Esperada ${target.name}, detectada ${detectedName} (${signed(v.cents ?? 0)} cent)`;
      }
    }
    renderStats();

    if (getSettings().autoAdvance) {
      advanceTimer = window.setTimeout(startTrial, AUTO_ADVANCE_MS);
    }
  }

  app.whenMic((m) => {
    mic = m;
    notice.remove();
    nextBtn.disabled = false;
    startTrial();
  });

  app.pitch.on(({ time, reading }) => {
    if (!listening || !mic) return;
    const elapsed = time - trialStart;
    if (elapsed < SETTLE_S) return;
    readings.push(reading);
    const v = verifyNote(target.midi, readings, { toleranceCents: getSettings().toleranceCents });
    if (v.ok) finish(true, time);
    else if (elapsed >= TIMEOUT_S) finish(false, time);
  });

  nextBtn.addEventListener('click', () => startTrial());
  renderStats();
  showTarget();
}
