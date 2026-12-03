import { el, type AppContext, type ViewHandle } from '../shared';
import { listAttempts } from '../../db';
import { readJSON, writeJSON } from '../../storage';
import { generateWarmup, type WarmupKind, type WarmupResult } from '../../practice/warmup';
import { gradeLabel } from '../../practice/scoring';

const STORAGE_KEY = 'ag.warmup';

const KIND_LABELS: Record<WarmupKind, string> = {
  escala: 'Escala',
  arpegios: 'Arpegios',
  cambios: 'Cambios de acordes',
  cromatico: 'Cromático 1-2-3-4',
  mixto: 'Mixto',
};
const KINDS = Object.keys(KIND_LABELS) as WarmupKind[];

const LEVEL_LABELS: Record<1 | 2 | 3, string> = {
  1: '1 Fácil',
  2: '2 Medio',
  3: '3 Difícil',
};

const BPM_MIN = 40;
const BPM_MAX = 160;
const BARS_MIN = 2;
const BARS_MAX = 16;
const QUICK_BARS = 12;
const HISTORY_SIZE = 10;

interface WarmupForm {
  kind: WarmupKind;
  level: 1 | 2 | 3;
  bpm: number;
  bars: number;
}

const DEFAULT_FORM: WarmupForm = { kind: 'escala', level: 1, bpm: 70, bars: 8 };

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Last form values from localStorage, sanitized. Defaults when missing or invalid. */
function loadForm(): WarmupForm {
  const raw = readJSON<unknown>(STORAGE_KEY, null);
  const saved: Partial<WarmupForm> = typeof raw === 'object' && raw !== null ? (raw as Partial<WarmupForm>) : {};
  const kind = KINDS.includes(saved.kind as WarmupKind) ? (saved.kind as WarmupKind) : DEFAULT_FORM.kind;
  const level = saved.level === 2 || saved.level === 3 ? saved.level : 1;
  return {
    kind,
    level,
    bpm: clampInt(saved.bpm, BPM_MIN, BPM_MAX, DEFAULT_FORM.bpm),
    bars: clampInt(saved.bars, BARS_MIN, BARS_MAX, DEFAULT_FORM.bars),
  };
}

function button(text: string, onClick: () => void, className?: string): HTMLButtonElement {
  const btn = el('button', { text, className, attrs: { type: 'button' } });
  btn.addEventListener('click', onClick);
  return btn;
}

function field(label: string, control: HTMLElement): HTMLElement {
  return el('label', { className: 'field' }, [el('span', { text: label }), control]);
}

function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff);
}

/** Calentamiento view: generates warm-up routines and sends them to Práctica with the microphone check. */
export function mountWarmup(root: HTMLElement, app: AppContext): ViewHandle {
  const form = loadForm();
  let current: WarmupResult | null = null;

  function saveForm(): void {
    writeJSON(STORAGE_KEY, form);
  }

  function generate(kind: WarmupKind, bars: number): WarmupResult {
    return generateWarmup({
      kind,
      bpm: form.bpm,
      bars,
      level: form.level,
      seed: randomSeed(),
    });
  }

  function openInPractice(result: WarmupResult): void {
    app.navigate('practica', { alphaTex: result.alphaTex, title: result.title, mode: 'warmup' });
  }

  // ---- Intro

  const intro = el('p', {
    className: 'warmup-intro',
    text: 'Calienta 2 a 5 minutos antes de practicar: así se sueltan los dedos sin cansarlos. Toca despacio y sin forzar la mano.',
  });

  // ---- Form

  const kindSel = el(
    'select',
    { attrs: { 'aria-label': 'Tipo de calentamiento' } },
    KINDS.map((k) => el('option', { text: KIND_LABELS[k], attrs: { value: k } })),
  );
  kindSel.value = form.kind;
  kindSel.addEventListener('change', () => {
    form.kind = kindSel.value as WarmupKind;
    saveForm();
  });

  const levelSel = el(
    'select',
    { attrs: { 'aria-label': 'Nivel' } },
    ([1, 2, 3] as const).map((l) => el('option', { text: LEVEL_LABELS[l], attrs: { value: String(l) } })),
  );
  levelSel.value = String(form.level);
  levelSel.addEventListener('change', () => {
    form.level = Number(levelSel.value) === 2 ? 2 : Number(levelSel.value) === 3 ? 3 : 1;
    saveForm();
  });

  const bpmIn = el('input', {
    attrs: { type: 'number', min: String(BPM_MIN), max: String(BPM_MAX), step: '1', 'aria-label': 'BPM' },
  });
  bpmIn.value = String(form.bpm);
  bpmIn.addEventListener('change', () => {
    form.bpm = clampInt(bpmIn.value, BPM_MIN, BPM_MAX, form.bpm);
    bpmIn.value = String(form.bpm);
    saveForm();
  });

  const barsIn = el('input', {
    attrs: { type: 'number', min: String(BARS_MIN), max: String(BARS_MAX), step: '1', 'aria-label': 'Compases' },
  });
  barsIn.value = String(form.bars);
  barsIn.addEventListener('change', () => {
    form.bars = clampInt(barsIn.value, BARS_MIN, BARS_MAX, form.bars);
    barsIn.value = String(form.bars);
    saveForm();
  });

  // ---- Result

  const resultBox = el('div', { className: 'panel warmup-result' });
  resultBox.hidden = true;

  function showResult(result: WarmupResult): WarmupResult {
    current = result;
    resultBox.replaceChildren(
      el('h3', { text: result.title }),
      el('p', { text: result.description }),
      el('details', { className: 'warmup-text' }, [
        el('summary', { text: 'Ver texto' }),
        el('pre', { text: result.alphaTex }),
      ]),
      el('div', { className: 'row' }, [
        button('Tocar con verificación', playCurrent, 'primary'),
      ]),
    );
    resultBox.hidden = false;
    return result;
  }

  function playCurrent(): void {
    const result = current ?? showResult(generate(form.kind, form.bars));
    openInPractice(result);
  }

  const generateBtn = button(
    'Generar',
    () => {
      showResult(generate(form.kind, form.bars));
    },
    'primary',
  );

  const quickBtn = button('Rutina rápida (5 min)', () => {
    openInPractice(generate('mixto', QUICK_BARS));
  });

  // ---- History

  const historyBox = el('div', { className: 'warmup-history' });

  async function refreshHistory(): Promise<void> {
    try {
      const all = await listAttempts(null);
      const warmups = all
        .filter((a) => a.songId === null)
        .sort((a, b) => b.date - a.date)
        .slice(0, HISTORY_SIZE);

      const body: HTMLElement[] = [el('h3', { text: 'Tus últimos calentamientos' })];
      if (warmups.length === 0) {
        body.push(el('p', { className: 'muted', text: 'Todavía no hay calentamientos registrados.' }));
      } else {
        const rows = warmups.map((a) =>
          el('tr', {}, [
            el('td', { text: new Date(a.date).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' }) }),
            el('td', { text: `${a.score.total} · ${gradeLabel(a.score.total)}` }),
            el('td', { text: `${Math.round(a.speed * 100)} %` }),
          ]),
        );
        body.push(
          el('table', { className: 'table' }, [
            el('thead', {}, [
              el('tr', {}, [
                el('th', { text: 'Fecha' }),
                el('th', { text: 'Puntuación' }),
                el('th', { text: 'Velocidad' }),
              ]),
            ]),
            el('tbody', {}, rows),
          ]),
        );
      }
      historyBox.replaceChildren(...body);
    } catch (err) {
      historyBox.replaceChildren(
        el('p', {
          className: 'error',
          text: `No se pudo leer el historial: ${err instanceof Error ? err.message : String(err)}`,
        }),
      );
    }
  }

  root.replaceChildren(
    intro,
    el('div', { className: 'panel' }, [
      el('div', { className: 'warmup-form' }, [
        field('Tipo', kindSel),
        field('Nivel', levelSel),
        field('BPM', bpmIn),
        field('Compases', barsIn),
      ]),
      el('div', { className: 'row' }, [generateBtn, quickBtn]),
    ]),
    resultBox,
    historyBox,
  );

  return {
    onShow() {
      void refreshHistory();
    },
  };
}
