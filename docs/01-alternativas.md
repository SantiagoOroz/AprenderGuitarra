# 01 — Alternativas existentes

Pregunta: ¿hay algo (idealmente gratis) que ya cubra la lista?
Respuesta corta: **no**. Hay piezas sueltas muy buenas, pero ninguna junta tus archivos
propios + micrófono + modos inteligentes + estadísticas, y menos gratis.

## Matriz de cobertura

Leyenda: ✅ sí · 🟡 parcial / limitado · ❌ no · 💲 solo en versión de pago

| Función | Rocksmith+ | Rocksmith 2014 + CDLC | Yousician | Moises | Guitar Pro 8 | TuxGuitar | ChartPlayer | UVR (Ultimate Vocal Remover) |
|---|---|---|---|---|---|---|---|---|
| Precio | 💲 suscripción | 💲 pago único + cable | 💲 (gratis muy limitado) | 💲 (gratis limitado) | 💲 pago único | Gratis (OSS) | Gratis (OSS, GPL-3) | Gratis (OSS) |
| Tus archivos (GP/MIDI/MusicXML) | ❌ catálogo propio | 🟡 formato propio (comunidad) | ❌ | ❌ | ✅ | ✅ GP/MIDI/MusicXML | 🟡 vía conversor | — |
| Tus MP3 | ❌ | ❌ | ❌ | ✅ | ✅ (pista de audio) | ❌ | 🟡 audio de la chart | ✅ |
| Velocidad/tono sin deformar | ✅ | ✅ (riff repeater) | 🟡 | ✅ | ✅ | 🟡 solo MIDI | ✅ | ❌ |
| Quitar la guitarra del MP3 | 🟡 | ❌ | ❌ | ✅ 💲 | ❌ | ❌ | ❌ | ✅ |
| Metrónomo sincronizado | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ | 🟡 | ❌ |
| Detección por micrófono (notas) | ✅ | ❌ (cable) | ✅ | ❌ | ❌ | ❌ | 🟡 (no documentado mic) | ❌ |
| Acordes acústica por micrófono | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | 🟡 | ❌ |
| Afinador permanente | ❌ pantalla aparte | ❌ | ❌ | ❌ | 🟡 | 🟡 | ❌ | ❌ |
| Timing adelantado/atrasado | 🟡 | 🟡 | 🟡 | ❌ | ❌ | ❌ | ❌ | ❌ |
| Wait mode | 🟡 | ❌ | 🟡 | ❌ | ❌ | ❌ | ❌ | ❌ |
| Speed trainer automático | 🟡 | ✅ | 🟡 | ❌ | ✅ (sin micrófono: sube por tiempo, no por aciertos) | ❌ | ❌ | ❌ |
| Calentamiento generado | 🟡 | ❌ | 🟡 | ❌ | ❌ | ❌ | ❌ | ❌ |
| Puntuación | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | 🟡 | ❌ |
| Heatmap de errores histórico | 🟡 | 🟡 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Grabarte y comparar | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

> Notas honestas: las celdas de apps comerciales salen de su descripción pública y pueden
> haber cambiado. "🟡" en Rocksmith/Yousician suele significar "existe algo parecido pero no
> exactamente como lo describes". ChartPlayer (github.com/mikeoliphant/ChartPlayer) tiene
> detección de notas/acordes, velocidad ajustable, loop y cambio de afinación, pero su README
> no menciona wait mode, puntuación detallada, estadísticas ni grabación.

## Otras piezas gratuitas útiles (aunque no construyas nada)

- **TuxGuitar / MuseScore 4** — abrir y editar GP/MIDI/MusicXML gratis.
- **Ultimate Vocal Remover (UVR5)** — separar guitarra/batería/bajo/voz en local, con interfaz.
- **Audacity** — grabarte, cambiar tempo/tono offline.
- **GuitarTuna / cualquier afinador** — afinar.
- **Basic Pitch (basicpitch.spotify.com)** — convertir audio a MIDI (transcripción aproximada).
- **OpenFret** — juego web con detección por micrófono (núcleo gratis, juego completo de pago);
  útil como referencia de que la detección en navegador funciona.

## Combinación "gratis sin programar" (lo mejor que se puede sin construir)

TuxGuitar (tabs, loop, velocidad del MIDI) + UVR (pista sin guitarra) + Audacity
(grabarte y bajar velocidad del audio) + afinador del móvil.
**Cubre:** 1.1, 1.2, 1.3, parte de 1.4 y 4.3 manual.
**No cubre:** nada de la sección 2 (micrófono), ni 3, ni 4.1/4.2. Es decir, justo lo que hace
que una app "te enseñe" en vez de "te acompañe".

## Conclusión

Si pagar no fuera problema, **Rocksmith+** sería lo más cercano, pero igual no aceptaría tus
archivos ni tus MP3. Como el requisito es *gratis* y *mis canciones*, **la decisión es construir**,
apoyándose fuertemente en librerías existentes (ver [02-arquitectura.md](02-arquitectura.md)).
Antes de empezar, vale la pena **probar ChartPlayer una tarde**: si su detección te convence,
podría servir de base o de referencia (es C#/.NET y GPL-3, lo cual es aceptable para uso personal).
