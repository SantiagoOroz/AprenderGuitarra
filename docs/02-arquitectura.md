# 02 — Arquitectura y decisiones

Cada decisión lleva su **por qué** y la **alternativa descartada**, para poder revisarla después.

---

## D1. Plataforma: app web local en el navegador (Chrome/Edge)

**Decisión:** aplicación web en TypeScript, servida en `localhost` con Vite. Sin servidor en
internet, sin cuentas. Opcional más adelante: empaquetarla con **Tauri** como app de escritorio.

**Por qué:**
- La librería que más trabajo ahorra (**alphaTab**) es JavaScript: lee Guitar Pro (3–8), MusicXML,
  MIDI y su propio formato de texto (alphaTex); dibuja partitura + tablatura; reproduce con
  sintetizador; tiene cursor, loop de rango y control de velocidad; y desde la v1.6 **sincroniza
  la tablatura con un MP3 externo** mediante *sync points* (incluye un editor visual para marcarlos).
- El navegador ya trae lo necesario para audio en tiempo real: Web Audio API, **AudioWorklet**
  (procesar el micrófono con baja latencia), MediaRecorder (grabar), IndexedDB/OPFS (guardar datos).
- Iterar en la interfaz (heatmap sobre la tab, afinador en barra superior) es mucho más rápido en HTML/CSS.

**Descartado:**
- *Python de escritorio (PyQt + librosa)*: excelente para análisis, pero dibujar tablaturas y
  sincronizarlas es reinventar alphaTab. Python queda solo para el preprocesado (D3).
- *Unity/Godot*: bueno para "note highway" estilo Rocksmith, pero no hay librería de tablatura
  comparable y la UI de gestión (biblioteca, estadísticas) cuesta más.
- *C#/.NET (base ChartPlayer)*: opción válida si ChartPlayer te convence, pero su formato es
  OpenSongChart, no tus GP/MusicXML.

---

## D2. Dos mundos separados: "preparar" (offline) vs "practicar" (tiempo real)

```
 ┌──────────── PREPARAR (una vez por canción, Python, puede tardar minutos) ───────────┐
 │ MP3 ─► separación de pistas ─► stems (batería, bajo, voz, otros, guitarra)          │
 │     ─► detección de pulsos/compases ─► beats.json (mapa de tempo)                  │
 │     ─► (opcional) acordes / transcripción ─► chords.json / borrador.mid           │
 │ GP/MusicXML/MIDI ─► (nada, alphaTab los lee directo)                               │
 └──────────────────────────────────── carpeta de la canción ─────────────────────────┘
                                         │
 ┌──────────── PRACTICAR (navegador, tiempo real) ─────────────────────────────────────┐
 │ alphaTab (tab + cursor) ◄── reloj común ──► reproductor de stems (velocidad/tono)  │
 │ micrófono ─► AudioWorklet ─► afinador / detector de notas / onsets ─► motor práctica │
 │ motor de práctica ─► wait mode, speed trainer, puntuación ─► IndexedDB (historial)  │
 │ grabadora ─► tus intentos guardados alineados con la pista                         │
 └──────────────────────────────────────────────────────────────────────────────────────┘
```

**Por qué:** separar pistas con IA o detectar pulsos con precisión es pesado y lento; no tiene
sentido hacerlo en tiempo real. Se hace una vez y se guarda. Así el navegador solo hace lo
liviano y la app es fluida.

**Descartado:** separar en el navegador (existen ports ONNX, pero son lentos y consumen mucha
memoria; no aporta nada para uso personal).

---

## D3. Preprocesado: un script Python por línea de comandos

**Decisión:** `preparar_cancion.py ruta/cancion.mp3` → crea `biblioteca/<canción>/` con:
`original.mp3`, `stems/*.wav` (o .ogg), `beats.json`, `meta.json` (+ opcionales).

**Herramientas (todas gratis):**
| Tarea | Elección | Alternativa |
|---|---|---|
| Separar guitarra | **audio-separator** (paquete Python que usa los modelos de UVR, incluidos RoFormer y Demucs) | Demucs `htdemucs_6s` directo; o la GUI de UVR a mano |
| Pulsos y compases | **Beat This!** (CPJKU, MIT, estado del arte 2024, da beats y downbeats) | librosa `beat_track` (peor con cambios de tempo), madmom |
| Acordes (opcional) | Chordino (Vamp) o un modelo de reconocimiento de acordes | — |
| Audio → MIDI (opcional) | **Basic Pitch** (Spotify, Apache 2.0) sobre el stem de guitarra | — |

**Por qué un CLI y no una GUI:** se usa pocas veces; una GUI es trabajo extra sin valor. Si
molesta, después se puede llamar desde la app (con Tauri) o con un botón que ejecute el script.

**Decisión sobre "quitar la guitarra":** en vez de *restar* la guitarra, se **reproducen todos
los stems excepto el de guitarra** (con volumen por stem). Ventajas: puedes bajar la guitarra
original al 20 % como guía en vez de silenciarla, o dejar solo batería+bajo.
Nota: la guitarra acústica a veces se cuela en el stem "otros"; por eso hay control por stem.

---

## D4. Formato interno de canción: "la tablatura manda, el audio se alinea"

**Decisión:** cada canción practicable tiene una **partitura de referencia** (GP/MusicXML/MIDI/alphaTex),
que define *qué notas se esperan y cuándo* (en compases/tiempos). El MP3/stems se **alinean**
a esa partitura con *sync points* de alphaTab (generados automáticamente a partir de `beats.json`
y corregibles en el editor de sincronía).

**Por qué:** todos los modos inteligentes (wait mode, timing, heatmap por compás, speed trainer)
necesitan saber la nota esperada y su compás. El MP3 solo no tiene esa información.

**Caso "solo tengo el MP3":** dos caminos, en este orden de preferencia:
1. Conseguir la tab de la canción (GP de comunidad) y alinearla. *Mejor resultado.*
2. Generar un borrador con Basic Pitch → MIDI y corregirlo en TuxGuitar/MuseScore. *Aceptable
   para riffs; malo para canciones completas.*
3. Modo "solo acordes": `chords.json` + metrónomo sincronizado; el motor de práctica valida
   acordes por compás (sin tab de notas).

---

## D5. Audio en tiempo real: un único reloj

**Decisión:** todo (reproducción de stems, metrónomo, cursor de alphaTab, detección del micrófono,
grabación) se referencia al **reloj de `AudioContext.currentTime`**, compensando
`outputLatency` y una **latencia de entrada calibrada** por el usuario (ver D7).

**Reproducción de stems con velocidad/tono:** **Signalsmith Stretch** (paquete npm
`signalsmith-stretch`, WASM en AudioWorklet, controla velocidad y semitonos por separado).
Alternativa: SoundTouchJS AudioWorklet (más simple, calidad algo menor).

**Integración con alphaTab:** alphaTab no puede mezclar sintetizador y pista de audio a la vez.
Decisión: usar su modo **"external media"** (`PlayerMode.EnabledExternalMedia` +
`IExternalMediaHandler`): *nuestro* reproductor de stems es el que manda el tiempo, y alphaTab
solo sigue (cursor y resaltado). Para canciones sin MP3, se usa el sintetizador de alphaTab.

---

## D6. Detección de lo que tocas (micrófono)

Tres detectores livianos, en un AudioWorklet, sobre el mismo flujo de micrófono:

| Detector | Algoritmo / librería | Uso |
|---|---|---|
| Altura monofónica | **pitchy** (McLeod Pitch Method, devuelve frecuencia + "claridad") | afinador, notas sueltas, riffs |
| Inicio de nota (onset) | flujo espectral (*spectral flux*) propio o **Essentia.js** / Meyda | timing (adelantado/atrasado) |
| Contenido armónico | **cromagrama** (12 bandas de nota, Meyda/Essentia.js) | verificar acordes |

**Decisión central — verificar, no transcribir:** como sabemos qué se espera, para un acorde
se compara el cromagrama con la "plantilla" de ese acorde (y de sus confusiones típicas) en una
ventana alrededor del momento esperado. Para una nota sola, se comprueba si la frecuencia
detectada coincide con la esperada (± ~40 cents, y aceptando octava si se configura).

**Plan B para polifonía (si la plantilla no alcanza):** Basic Pitch en el navegador
(`@spotify/basic-pitch`) por ventanas cortas. Más preciso con notas múltiples, pero más latencia
y CPU; se usa solo si los acordes con cromagrama fallan demasiado.

---

## D7. Calibración de latencia (obligatoria)

**Decisión:** pantalla de calibración la primera vez: suena un clic 16 veces, tú tocas una cuerda
al ritmo; la app mide el desfase medio entre clic y tu onset y lo guarda. Sin esto, el análisis
de timing estaría sesgado 30–150 ms (todo parecería "atrasado").

---

## D8. Datos y persistencia

**Decisión:** todo local.
- **Biblioteca** (archivos de canciones, stems): carpeta en disco elegida una vez con la
  *File System Access API* (Chrome/Edge lo permiten), o con Tauri si se empaqueta.
- **Historial** (intentos, notas falladas por compás, velocidades alcanzadas): **IndexedDB** vía
  la librería **Dexie**.
- **Grabaciones**: OPFS (sistema de archivos privado del navegador) o la misma carpeta de biblioteca.

Modelo de datos mínimo:
```
Song      { id, titulo, archivoTab, stems[], syncPoints[], afinacion }
Session   { id, songId, fecha, rango(compases), velocidad, modo }
NoteEvent { sessionId, compas, tiempo, esperada, detectada, ok, desvioMs }
Recording { sessionId, archivo, offsetMs }
```
Con `NoteEvent` se calcula todo: puntuación, heatmap por compás, progreso del speed trainer.

---

## D9. Stack resumido

| Capa | Herramienta | Licencia |
|---|---|---|
| Lenguaje/app | TypeScript + Vite (sin framework pesado; Svelte o Preact si hace falta) | MIT |
| Tablatura/partitura/reproducción | **alphaTab** | MPL-2.0 |
| Velocidad/tono de audio | **signalsmith-stretch** (o SoundTouchJS) | revisar / LGPL |
| Pitch | **pitchy** | MIT |
| Features (chroma, onsets) | **Meyda** o **Essentia.js** | MIT / AGPL |
| Polifonía (plan B) | **@spotify/basic-pitch** | Apache-2.0 |
| Base de datos | **Dexie** (IndexedDB) | Apache-2.0 |
| Preprocesado | Python + **audio-separator** + **Beat This!** (+ basic-pitch) | MIT / varios |
| Editar tabs a mano | **TuxGuitar** o **MuseScore 4** (fuera de la app) | LGPL / GPL |
| Empaquetado (opcional) | **Tauri** | MIT/Apache |

Licencias: para uso personal ninguna es un problema (incluso GPL/AGPL). Solo importarían si algún
día lo distribuyeras.

---

## D10. Acceso por link, sin instalar nada (decidido 2026-12-02)

**Pedido:** poder usar la app con un link, sin descargarla.

**Decisión:** publicar la app ya compilada (archivos estáticos) en **GitHub Pages**, que es gratis.
Un workflow de GitHub Actions (`.github/workflows/pages.yml`) la vuelve a publicar en cada push.

Por qué GitHub Pages y no otras opciones:
- Sirve por **HTTPS**, así que el navegador permite el micrófono, los AudioWorklets y la base de datos local.
  Con un archivo abierto con doble clic (`file://`) nada de eso funciona.
- No hace falta servidor ni cuenta nueva: ya tienes `gh` con sesión iniciada.
- Netlify o Cloudflare Pages servirían igual. Un artifact de Claude se descartó porque corre en un
  iframe aislado, donde el micrófono, los workers de alphaTab e IndexedDB no son fiables.

Consecuencias:
- **Tus canciones nunca se suben.** El link solo entrega el programa. Los archivos se importan desde tu PC y se
  guardan en IndexedDB **de ese navegador** (Dexie). Cambia D8: la biblioteca ya no es una carpeta del disco,
  sino copias dentro del navegador. Así funciona en cualquier navegador, no solo con la File System Access API.
  Al primer import se pide almacenamiento persistente (`navigator.storage.persist()`).
- En otra PC o en otro navegador la biblioteca está vacía (no hay nube, a propósito: ver "Qué NO hacer").
- El repositorio tiene que ser **público** para usar Pages gratis. El código no contiene nada personal.
  El `.gitignore` excluye los audios y las tabs.
- Se puede "instalar" como app desde Chrome/Edge (manifest), pero no es obligatorio.

**Separación de pistas:** sigue siendo offline (D3), porque Demucs en el navegador tarda demasiado.
Hay dos caminos gratuitos: el script `tools/preparar_cancion.py` (audio-separator + Beat This!) o
**Ultimate Vocal Remover** (programa con ventana, sin Python). En los dos casos después
arrastras la carpeta resultante a la Biblioteca. Una canción sin pistas separadas se puede practicar igual,
con su MP3 completo o solo con la tablatura (el sintetizador de alphaTab toca la tab).

**Tempo en el navegador:** si no hay `beats.json`, la app estima los BPM y los pulsos del MP3
(`src/dsp/tempo.ts`, flujo espectral + autocorrelación). Es menos preciso que Beat This!, pero no
requiere nada instalado. Siempre se puede corregir a mano (tap tempo).
