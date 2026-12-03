import type { MicCapture } from '../audio/mic';
import { median, quantile } from '../dsp/stats';
import { getLatencyMs, hasCalibratedLatency, setLatencyMs } from '../storage';
import { el, waitUntilContextTime, type AppContext } from './shared';

const CLICKS = 16;
const BPM = 90;
const INTERVAL_S = 60 / BPM;
/** The first clicks are a count-in; the player is not yet locked to the tempo. */
const DISCARD = 4;
const MATCH_WINDOW_S = 0.25;
const MIN_PAIRS = 6;
const CLICK_BURST_S = 0.02;
const CLICK_FREQ_HZ = 1000;
/** Sanity bounds for a plausible latency (ms). */
const PLAUSIBLE_MS: [number, number] = [-50, 400];

/** Schedules one 1 kHz, 20 ms click at an exact AudioContext time. Never uses setInterval. */
function scheduleClick(ctx: AudioContext, when: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = CLICK_FREQ_HZ;
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(0.5, when + 0.002);
  gain.gain.linearRampToValueAtTime(0, when + CLICK_BURST_S);
  osc.connect(gain).connect(ctx.destination);
  osc.start(when);
  osc.stop(when + CLICK_BURST_S + 0.005);
}

export interface CalibrationResult {
  pairs: number;
  total: number;
  medianMs: number | null;
  iqrMs: number | null;
  deltas: number[];
  saved: boolean;
  message: string;
}

/**
 * Pure analysis: pairs each click (after the count-in) with the nearest onset within the
 * match window and returns latency = median(onset - click).
 */
export function analyzeCalibration(clicks: readonly number[], onsets: readonly number[]): CalibrationResult {
  const deltas: number[] = [];
  for (let i = DISCARD; i < clicks.length; i++) {
    let best: number | null = null;
    for (const o of onsets) {
      const d = o - clicks[i];
      if (Math.abs(d) <= MATCH_WINDOW_S && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
    if (best !== null) deltas.push(best);
  }
  const total = clicks.length - DISCARD;
  if (deltas.length === 0) {
    return { pairs: 0, total, medianMs: null, iqrMs: null, deltas, saved: false, message: 'No se detectó ningún golpe.' };
  }
  const medianMs = median(deltas) * 1000;
  const iqrMs = (quantile(deltas, 0.75) - quantile(deltas, 0.25)) * 1000;
  return {
    pairs: deltas.length,
    total,
    medianMs,
    iqrMs,
    deltas,
    saved: false,
    message: '',
  };
}

export function mountCalibration(root: HTMLElement, app: AppContext): void {
  let mic: MicCapture | null = null;
  let running = false;

  const startBtn = el('button', { text: 'Empezar calibración', attrs: { type: 'button' } });
  startBtn.disabled = true;
  const progress = el('div', { className: 'stats', attrs: { 'aria-live': 'polite' } });
  const result = el('div', { className: 'result-box' });
  const saved = el('div', { className: 'muted' });
  const info = el('div', { className: 'muted small' });
  const notice = el('p', { className: 'muted', text: 'Activa el micrófono para calibrar.' });

  root.replaceChildren(
    el('h2', { text: 'Calibración de latencia' }),
    el('p', {
      className: 'muted',
      text: `Usa auriculares. Sonarán ${CLICKS} clics a ${BPM} BPM: pulsa una cuerda al ritmo de cada clic. Los 4 primeros son de cuenta atrás y no cuentan.`,
    }),
    el('div', { className: 'row' }, [startBtn]),
    progress,
    result,
    saved,
    info,
    notice,
  );

  function renderSaved(): void {
    saved.textContent = hasCalibratedLatency()
      ? `Latencia guardada: ${getLatencyMs().toFixed(0)} ms.`
      : 'Sin calibrar todavía (se usa 0 ms).';
  }

  function renderInfo(m: MicCapture): void {
    const base = m.baseLatency;
    const out = m.outputLatency;
    info.textContent = `AudioContext: baseLatency ${base === undefined ? 'no disponible' : `${(base * 1000).toFixed(1)} ms`}, outputLatency ${out === undefined ? 'no disponible' : `${(out * 1000).toFixed(1)} ms`}.`;
  }

  async function run(m: MicCapture): Promise<void> {
    running = true;
    startBtn.disabled = true;
    result.replaceChildren();
    const ctx = m.context;
    const t0 = ctx.currentTime + 1;
    const clicks = Array.from({ length: CLICKS }, (_, i) => t0 + i * INTERVAL_S);
    clicks.forEach((t) => scheduleClick(ctx, t));

    const lastClick = clicks[CLICKS - 1];
    const onsets: number[] = [];
    const unsubscribe = m.onsets.on((t) => {
      if (t >= t0 - MATCH_WINDOW_S && t <= lastClick + MATCH_WINDOW_S + 0.2) onsets.push(t);
    });

    await waitUntilContextTime(ctx, lastClick + MATCH_WINDOW_S + 0.3, () => {
      const done = clicks.filter((c) => c <= ctx.currentTime).length;
      progress.textContent = `Clic ${Math.min(done, CLICKS)} de ${CLICKS}`;
    });
    unsubscribe();
    progress.textContent = '';

    const res = analyzeCalibration(clicks, onsets);
    renderResult(res);
    running = false;
    startBtn.disabled = false;
  }

  function renderResult(res: CalibrationResult): void {
    result.replaceChildren();
    if (res.medianMs === null || res.iqrMs === null) {
      result.append(el('p', { className: 'error', text: `${res.message} Prueba de nuevo, más cerca del micrófono y con auriculares.` }));
      return;
    }
    const [lo, hi] = PLAUSIBLE_MS;
    const plausible = res.medianMs >= lo && res.medianMs <= hi;
    const enough = res.pairs >= MIN_PAIRS;
    let message: string;
    if (!enough) {
      message = `Solo ${res.pairs} de ${res.total} golpes detectados (mínimo ${MIN_PAIRS}). No se guarda. Repite la calibración.`;
    } else if (!plausible) {
      message = `La latencia medida (${res.medianMs.toFixed(0)} ms) no parece plausible. No se guarda. Revisa que los clics no se oigan por altavoz.`;
    } else {
      const ok = setLatencyMs(res.medianMs);
      message = ok ? 'Calibración guardada.' : 'Calibración calculada, pero no se pudo guardar (almacenamiento bloqueado).';
      res.saved = ok;
    }
    result.append(
      el('div', { className: 'stat-grid' }, [
        el('div', {}, [el('span', { className: 'label', text: 'Latencia mediana' }), el('strong', { text: `${res.medianMs.toFixed(0)} ms` })]),
        el('div', {}, [el('span', { className: 'label', text: 'Dispersión (IQR)' }), el('strong', { text: `${(res.iqrMs ?? 0).toFixed(0)} ms` })]),
        el('div', {}, [el('span', { className: 'label', text: 'Golpes usados' }), el('strong', { text: `${res.pairs} / ${res.total}` })]),
      ]),
      el('p', { text: message }),
    );
    renderSaved();
  }

  app.whenMic((m) => {
    mic = m;
    notice.remove();
    startBtn.disabled = false;
    renderInfo(m);
  });

  startBtn.addEventListener('click', () => {
    if (mic && !running) void run(mic);
  });

  renderSaved();
}
