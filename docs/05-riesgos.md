# 05 — Riesgos técnicos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| **El micrófono oye la pista** y la confunde con tu guitarra | Alta (con parlantes) | Alto | Auriculares al tocar con pista. Plan futuro: cancelación usando la señal conocida de la pista. |
| **Acordes rasgueados mal verificados** (acústica, micrófono de notebook) | Media | Alto | Verificar contra lo esperado con cromagrama; tolerancia configurable; plan B Basic Pitch. Probar en Fase 1. |
| **Latencia** de entrada/salida en Windows (navegador) sesga el timing | Alta | Medio | Calibración obligatoria (D7); usar `outputLatency`; preferir Chrome/Edge; con interfaz de audio USB mejora mucho. |
| **Stem de guitarra mal separado** (se cuela en "otros", artefactos) | Media | Medio | Probar varios modelos; mezclador por pista; dejar la guitarra original a volumen bajo en vez de 0. |
| **Tab desalineada** con el MP3 (tempo variable, intro distinta) | Alta | Medio | Sync points generados desde `beats.json` + editor de sincronía de alphaTab para corregir a mano. |
| **Notas graves** (Mi 82 Hz) detectadas una octava arriba/abajo | Media | Bajo | Ventana de análisis suficiente (≥ 2048 muestras); aceptar errores de octava en modo tolerante. |
| **Ruido / falsos positivos** en wait mode (avanza sin tocar) | Media | Medio | Umbral de volumen + claridad mínima + confirmación en 2 ventanas. |
| **Alcance** demasiado grande y el proyecto se abandona | Media | Alto | Fases con valor propio; Fase 2 ya es útil aunque no se haga lo demás. |
| Librería abandonada (ej. Demucs upstream está en solo lectura desde 2025) | Baja | Bajo | Usar audio-separator (activo) o UVR; el preprocesado es reemplazable porque solo produce archivos. |

## Hardware recomendado (no obligatorio)
- **Auriculares** (imprescindible para tocar con pista).
- Micrófono decente o la guitarra con preamplificador + **interfaz de audio USB** barata: mejora
  detección y latencia más que cualquier ajuste de software.
- GPU NVIDIA acelera la separación de pistas, pero no es necesaria (con CPU tarda unos minutos por canción).

## Fuentes consultadas (diciembre 2026)
- alphaTab — sincronía audio/video y release 1.6: https://alphatab.net/docs/guides/audio-video-sync ,
  https://alphatab.net/docs/releases/release1_6 , https://alphatab.net/docs/guides/media-sync-editor
- Signalsmith Stretch (Web Audio): https://npmjs.com/package/signalsmith-stretch
- SoundTouchJS AudioWorklet: https://github.com/ZVK/soundtouch-js
- audio-separator: https://pypi.org/project/audio-separator/
- Demucs (estado del repositorio y modelo 6 pistas): https://aireiter.com/blog/demucs-stem-separation-models-flags-cost
- Beat This!: https://pypi.org/project/beat-this/ , https://arxiv.org/html/2407.21658v1
- Basic Pitch: https://github.com/spotify/basic-pitch , https://github.com/spotify/basic-pitch-ts
- ChartPlayer: https://github.com/mikeoliphant/ChartPlayer
- OpenFret: https://openfret.com
- libreguitar (detección de notas en tiempo real, OSS): https://github.com/eozd/libreguitar
- Alternativas a Rocksmith: https://alternativeto.net/software/rocksmith/
