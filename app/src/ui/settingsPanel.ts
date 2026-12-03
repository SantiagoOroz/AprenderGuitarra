import { MicCapture } from '../audio/mic';
import type { HumHz } from '../dsp/filters';
import { DEFAULT_SETTINGS, getSettings, resetSettings, updateSettings, type GateMode, type Settings } from '../settings';
import { chooseDevice, el, type AppContext } from './shared';

type NumericKey = 'a4' | 'toleranceCents' | 'rmsThreshold' | 'clarityThreshold' | 'chordMargin';

interface NumberField {
  key: NumericKey;
  label: string;
  hint: string;
  step: string;
  min: string;
  max: string;
}

const FIELDS: NumberField[] = [
  { key: 'a4', label: 'Referencia A4 (Hz)', hint: 'Normalmente 440. Algunos usan 432.', step: '0.1', min: '400', max: '480' },
  { key: 'toleranceCents', label: 'Tolerancia de nota (cent)', hint: 'Desvío máximo aceptado en la prueba de notas.', step: '1', min: '5', max: '100' },
  { key: 'rmsThreshold', label: 'Umbral de volumen manual (RMS)', hint: 'Solo se usa con "Umbral manual". Con "Automático" se calcula solo.', step: '0.001', min: '0.001', max: '0.2' },
  { key: 'clarityThreshold', label: 'Claridad mínima de la nota (0.70–0.99)', hint: 'Más alto = más estricto con lecturas dudosas.', step: '0.01', min: '0.7', max: '0.99' },
  { key: 'chordMargin', label: 'Margen de acorde', hint: 'Cuánto puede quedar el acorde esperado detrás del mejor candidato.', step: '0.01', min: '0', max: '0.5' },
];

/** Small settings panel. Values are validated and persisted by settings.ts. */
export function mountSettingsPanel(root: HTMLElement, app: AppContext): void {
  const inputs = new Map<NumericKey, HTMLInputElement>();
  const auto = el('input', { attrs: { type: 'checkbox', id: 'set-auto' } });
  const status = el('p', { className: 'muted small', attrs: { 'aria-live': 'polite' } });

  const deviceSel = el('select', { attrs: { id: 'set-device' } });
  const humSel = el('select', { attrs: { id: 'set-hum' } });
  const gateSel = el('select', { attrs: { id: 'set-gate' } });

  const syncFromStore = (): void => {
    const s = getSettings();
    for (const f of FIELDS) {
      const input = inputs.get(f.key);
      if (input) input.value = String(s[f.key]);
    }
    auto.checked = s.autoAdvance;
    humSel.value = String(s.humHz);
    gateSel.value = s.gateMode;
    if (deviceSel.value !== s.deviceId && [...deviceSel.options].some((o) => o.value === s.deviceId)) {
      deviceSel.value = s.deviceId;
    }
  };

  const rows = FIELDS.map((f) => {
    const input = el('input', {
      attrs: { type: 'number', id: `set-${f.key}`, step: f.step, min: f.min, max: f.max },
    });
    inputs.set(f.key, input);
    input.addEventListener('change', () => {
      const v = Number(input.value);
      updateSettings({ [f.key]: v } as Partial<Settings>);
      syncFromStore();
      status.textContent = 'Ajustes guardados.';
    });
    return el('label', { className: 'field' }, [
      el('span', { className: 'label', text: f.label }),
      input,
      el('span', { className: 'muted small', text: f.hint }),
    ]);
  });

  async function loadDevices(): Promise<void> {
    try {
      const list = await MicCapture.listInputs();
      const opts = [el('option', { text: 'Predeterminado del sistema', attrs: { value: '' } })];
      for (const d of list) opts.push(el('option', { text: d.label, attrs: { value: d.deviceId } }));
      deviceSel.replaceChildren(...opts);
      syncFromStore();
    } catch {
      status.textContent = 'No se pudo leer la lista de micrófonos.';
    }
  }
  deviceSel.addEventListener('change', async () => {
    const err = await chooseDevice(app, deviceSel.value);
    status.textContent = err ?? 'Micrófono guardado.';
  });

  const humOptions: [HumHz, string][] = [
    [50, '50 Hz (Europa, gran parte de Latinoamérica)'],
    [60, '60 Hz (América del Norte, parte de Sudamérica)'],
    ['off', 'Desactivado'],
  ];
  humSel.replaceChildren(...humOptions.map(([v, t]) => el('option', { text: t, attrs: { value: String(v) } })));
  humSel.addEventListener('change', () => {
    const v = humSel.value === 'off' ? 'off' : (Number(humSel.value) as 50 | 60);
    updateSettings({ humHz: v });
    status.textContent = 'Ajustes guardados.';
  });

  const gateOptions: [GateMode, string][] = [
    ['auto', 'Automático (según el ruido medido)'],
    ['manual', 'Umbral manual (campo de arriba)'],
  ];
  gateSel.replaceChildren(...gateOptions.map(([v, t]) => el('option', { text: t, attrs: { value: v } })));
  gateSel.addEventListener('change', () => {
    updateSettings({ gateMode: gateSel.value === 'manual' ? 'manual' : 'auto' });
    status.textContent = 'Ajustes guardados.';
  });

  auto.addEventListener('change', () => {
    updateSettings({ autoAdvance: auto.checked });
    status.textContent = 'Ajustes guardados.';
  });

  const reset = el('button', { text: 'Restaurar valores', attrs: { type: 'button' } });
  reset.addEventListener('click', () => {
    resetSettings();
    syncFromStore();
    status.textContent = `Valores restaurados (A4 ${DEFAULT_SETTINGS.a4} Hz).`;
  });

  root.replaceChildren(
    el('h2', { text: 'Ajustes' }),
    el('p', { className: 'muted', text: 'Se guardan en este navegador. Los valores fuera de rango se ajustan automáticamente.' }),
    el('label', { className: 'field' }, [
      el('span', { className: 'label', text: 'Micrófono' }),
      deviceSel,
      el('span', { className: 'muted small', text: 'Elige la entrada que quieres usar. Si no aparece, activa el micrófono una vez.' }),
    ]),
    el('label', { className: 'field' }, [
      el('span', { className: 'label', text: 'Filtro de zumbido eléctrico' }),
      humSel,
      el('span', { className: 'muted small', text: 'Quita el zumbido de 50 o 60 Hz. El Diagnóstico lo detecta solo.' }),
    ]),
    el('label', { className: 'field' }, [
      el('span', { className: 'label', text: 'Umbral de volumen' }),
      gateSel,
      el('span', { className: 'muted small', text: 'Automático: se adapta al ruido de fondo de tu micrófono.' }),
    ]),
    ...rows,
    el('label', { className: 'check' }, [auto, ' Avanzar automáticamente en la prueba de notas']),
    el('div', { className: 'row' }, [reset]),
    status,
  );
  syncFromStore();
  void loadDevices();
}
