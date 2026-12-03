import './style.css';
import { Emitter } from './audio/emitter';
import { HOP_SIZE, MicCapture, MicError } from './audio/mic';
import { PitchTracker, type PitchEvent } from './dsp/pitch';
import { RunningFloor, resolveGate } from './dsp/gate';
import { chromaFromSamples } from './dsp/chroma';

/** Frames below gate x this factor do not update the live chord guess. */
const LIVE_CHORD_GATE_FACTOR = 2;
import { getSettings, onSettingsChange } from './settings';
import { getLatencyMs, hasCalibratedLatency, loadDiagnostic } from './storage';
import { TunerBar } from './ui/tunerBar';
import { mountDiagnostics } from './ui/diagnostics';
import { mountNoteTest } from './ui/noteTest';
import { mountChordTest } from './ui/chordTest';
import { mountVerification } from './ui/verification';
import { mountCalibration } from './ui/calibration';
import { mountResults } from './ui/results';
import { mountSettingsPanel } from './ui/settingsPanel';
import type { AppContext, ViewHandle } from './ui/shared';
import type { NavParams, ViewName } from './core/contracts';
import { mountLibrary } from './ui/views/library';
import { mountPractice } from './ui/views/practice';
import { mountWarmup } from './ui/views/warmup';
import { mountTrainers } from './ui/views/trainers';
import { mountProgress } from './ui/views/progress';
import { importCifra, readHashPayload } from './library/cifraImport';

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Falta el elemento #${id} en index.html`);
  return node as T;
}

const pitch = new Emitter<PitchEvent>();
let mic: MicCapture | null = null;
let tracker: PitchTracker | null = null;
/** Running noise floor over the last 5 s of frames (used when no diagnostic is saved). */
let floorTracker: RunningFloor | null = null;
const micWaiters: ((m: MicCapture) => void)[] = [];

const views = new Map<ViewName, ViewHandle>();
let currentView: ViewName | null = null;

const app: AppContext = {
  pitch,
  startMic,
  navigate,
  whenMic(cb) {
    if (mic) cb(mic);
    else micWaiters.push(cb);
  },
  currentMic() {
    return mic;
  },
};

// Tuner bar: always visible, fed by the same pitch analyses as the tests.
const tuner = new TunerBar(byId('tuner-bar'));
pitch.on((ev) => tuner.update(ev));
onSettingsChange((s) => {
  mic?.setHumHz(s.humHz);
});

// Panels
mountDiagnostics(byId('tab-diagnostico'), app);
mountNoteTest(byId('tab-notas'), app);
mountChordTest(byId('tab-acordes'), app);
mountVerification(byId('tab-verificacion'), app);
mountCalibration(byId('tab-calibracion'), app);
const results = mountResults(byId('tab-resultados'));
mountSettingsPanel(byId('view-ajustes'), app);

views.set('biblioteca', mountLibrary(byId('view-biblioteca'), app));
views.set('practica', mountPractice(byId('view-practica'), app));
views.set('calentamiento', mountWarmup(byId('view-calentamiento'), app));
views.set('entrenadores', mountTrainers(byId('view-entrenadores'), app));
views.set('progreso', mountProgress(byId('view-progreso'), app));

const viewButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'));
function navigate(view: ViewName, params: NavParams = {}): void {
  if (currentView && currentView !== view) views.get(currentView)?.onHide?.();
  currentView = view;
  for (const b of viewButtons) {
    const active = b.dataset.view === view;
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    byId(`view-${b.dataset.view}`).hidden = !active;
  }
  views.get(view)?.onShow?.(params);
}
for (const b of viewButtons) b.addEventListener('click', () => navigate(b.dataset.view as ViewName));

// Tabs
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('#view-laboratorio [role="tab"][data-tab]'));
function showTab(name: string): void {
  for (const t of tabs) {
    const active = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(active));
    byId(`tab-${t.dataset.tab}`).hidden = !active;
  }
  if (name === 'resultados') results.refresh();
}
for (const t of tabs) t.addEventListener('click', () => showTab(t.dataset.tab ?? 'diagnostico'));

// Microphone
const micBtn = byId<HTMLButtonElement>('btn-mic');
const micStatus = byId('mic-status');
const micError = byId('mic-error');

function renderLatencyStatus(): string {
  return hasCalibratedLatency()
    ? `Latencia calibrada: ${getLatencyMs().toFixed(0)} ms.`
    : 'Sin calibrar (pestaña Calibración).';
}

let micStarting: Promise<MicCapture | null> | null = null;
function startMic(): Promise<MicCapture | null> {
  if (mic) return Promise.resolve(mic);
  micStarting ??= doStartMic().finally(() => {
    micStarting = null;
  });
  return micStarting;
}
micBtn.addEventListener('click', () => void startMic());

async function doStartMic(): Promise<MicCapture | null> {
  micBtn.disabled = true;
  micError.hidden = true;
  try {
    const s = getSettings();
    const m = await MicCapture.start({ deviceId: s.deviceId || undefined, humHz: s.humHz });
    mic = m;
    tracker = new PitchTracker(m.sampleRate, { clarityThreshold: s.clarityThreshold });
    floorTracker = new RunningFloor(Math.ceil((5 * m.sampleRate) / HOP_SIZE));
    m.frames.on((frame) => {
      if (!tracker || !floorTracker) return;
      const cur = getSettings();
      // Gate for this frame: from the floor known before this frame (no look-ahead).
      tracker.rmsThreshold = resolveGate(cur, loadDiagnostic()?.floor ?? null, floorTracker.quantile());
      tracker.clarityThreshold = cur.clarityThreshold;
      const analysis = tracker.analyze(frame.samples);
      floorTracker.push(analysis.raw.rms);
      pitch.emit({ time: frame.time, reading: analysis.reading, analysis, gate: tracker.rmsThreshold });
      // Live chord guess in the top bar, only on clearly audible frames.
      const loud = analysis.raw.rms >= tracker.rmsThreshold * LIVE_CHORD_GATE_FACTOR;
      tuner.updateChord(loud ? chromaFromSamples(frame.samples, m.sampleRate, cur.a4) : null);
    });
    micBtn.textContent = 'Micrófono activo';
    micStatus.textContent = `Micrófono activo a ${m.sampleRate} Hz. ${renderLatencyStatus()}`;
    tuner.setStatus(`Micrófono activo · ${m.sampleRate} Hz`);
    for (const w of micWaiters.splice(0)) w(m);
    return m;
  } catch (err) {
    micBtn.disabled = false;
    micError.hidden = false;
    micError.textContent = err instanceof MicError ? err.message : `Error inesperado: ${String(err)}`;
    tuner.setStatus('Micrófono no disponible');
    return null;
  }
}

/** Imports a chord sheet sent by the Cifra Club bookmarklet (#cifra=...) and opens it in Práctica. */
async function openCifraFromHash(): Promise<void> {
  const payload = readHashPayload(location.hash);
  // Drop the hash so a reload does not import the same song again.
  history.replaceState(null, '', location.pathname + location.search);
  if (!payload) {
    navigate('biblioteca');
    window.alert('No se entendió el texto enviado desde Cifra Club. Prueba otra vez con el marcador «→ Guitarra».');
    return;
  }
  try {
    const id = await importCifra(payload);
    navigate('practica', { songId: id, mode: 'wait' });
  } catch (err) {
    navigate('biblioteca');
    window.alert(`No se pudo importar la canción: ${err instanceof Error ? err.message : String(err)}`);
  }
}

window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#cifra=')) void openCifraFromHash();
});

showTab('diagnostico');
if (location.hash.startsWith('#cifra=')) void openCifraFromHash();
else navigate('biblioteca');
