# 03 — Las funciones, una por una

Para cada función: **qué hace la librería gratis**, **qué construyes tú**, **dificultad** (1 = trivial,
5 = proyecto de investigación) y **decisiones** concretas.

Resumen:

| # | Función | Dificultad | Lo resuelve sobre todo |
|---|---|---|---|
| 1.1 | Archivos locales (MIDI, GP, MusicXML, MP3/WAV) | 1 | alphaTab + Web Audio |
| 1.2 | Velocidad y tono sin deformar | 2 | alphaTab + Signalsmith Stretch |
| 1.3 | Quitar la guitarra del MP3 | 2 | audio-separator / Demucs (offline) |
| 1.4 | Metrónomo inteligente sincronizado | 2 | Beat This! + Web Audio |
| 2.1 | Escucha por micrófono (notas y acordes) | **4** | pitchy + cromagrama (tú) |
| 2.2 | Afinador permanente | 1 | pitchy |
| 2.3 | Timing adelantado/atrasado | 3 | onsets + calibración (tú) |
| 3.1 | Wait mode | 3 | motor de práctica (tú) + alphaTab |
| 3.2 | Speed trainer | 2 | motor de práctica (tú) |
| 3.3 | Generador de calentamiento | 2 | alphaTex generado (tú) |
| 4.1 | Puntuación | 2 | datos de NoteEvent (tú) |
| 4.2 | Heatmap de errores | 2 | alphaTab `boundsLookup` + Dexie |
| 4.3 | Grabadora de autoevaluación | 2 | AudioWorklet/MediaRecorder |

La única pieza realmente difícil es **2.1** (y por extensión la calidad de 2.3, 3.1 y 4.1, que
dependen de ella). Por eso la hoja de ruta la ataca pronto con un prototipo.

---

## 1. Reproductor y biblioteca

### 1.1 Soporte universal de archivos locales — dificultad 1
- **Gratis:** alphaTab abre Guitar Pro 3–8 (`.gp3/.gp4/.gp5/.gpx/.gp`), MusicXML, MIDI y alphaTex.
  MP3/WAV/OGG/FLAC los decodifica el navegador (`decodeAudioData`).
- **Construyes:** pantalla de biblioteca (lista de carpetas), arrastrar y soltar, asociar
  "tab + audio" de una misma canción.
- **Decisiones:**
  - Una canción = una carpeta. Simple de respaldar y de editar a mano.
  - PowerTab (`.ptb`) u otros formatos raros: convertir antes con TuxGuitar (no soportarlos dentro).
  - MIDI no trae digitación de guitarra: alphaTab la deduce; si queda rara, corregir en TuxGuitar.

### 1.2 Control de velocidad y tono — dificultad 2
- **Gratis:** alphaTab ya cambia velocidad del sintetizador (`playbackSpeed`). Para MP3/stems,
  **Signalsmith Stretch** cambia velocidad sin alterar tono y tono sin alterar velocidad.
- **Construyes:** controles (25 %–150 %, ±12 semitonos) y que el cursor de la tab siga al audio
  estirado (vía modo *external media* de alphaTab).
- **Decisiones:**
  - Velocidad en **% del original**, no en BPM absolutos (las canciones reales tienen tempo variable);
    se muestra el BPM equivalente como información.
  - Transporte de tono también transpone la tab visualmente (alphaTab soporta transposición),
    con opción "mantener digitación + capo virtual".
  - Debajo de ~50 % el estiramiento suena artificial: aceptado; a esas velocidades suele ser
    mejor usar el sintetizador de la tab.

### 1.3 Separador automático de instrumentos — dificultad 2
- **Gratis:** audio-separator (modelos de UVR: RoFormer, MDX, Demucs) o Demucs `htdemucs_6s`
  (6 pistas: voz, batería, bajo, guitarra, piano, otros).
- **Construyes:** el script de preparación (D3) y un mezclador por pista en la app.
- **Decisiones:**
  - **Offline**, una vez por canción (unos minutos con CPU; segundos/minuto con GPU NVIDIA).
  - Guardar todas las pistas; la "pista sin guitarra" es una *mezcla en vivo* de las demás.
  - Probar 2–3 modelos con 3 canciones tuyas antes de fijar uno: la calidad del stem de guitarra
    varía mucho entre modelos y géneros (es la pista más difícil de separar).
  - Si la separación automática decepciona, plan B: **UVR con interfaz** a mano, mismo resultado en carpeta.

### 1.4 Metrónomo inteligente — dificultad 2
- **Gratis:** Beat This! da los tiempos exactos de cada pulso y primer tiempo de compás del MP3.
  Las tabs ya traen su mapa de tempo.
- **Construyes:** el metrónomo con Web Audio (clics programados con antelación sobre
  `AudioContext.currentTime`, **nunca** con `setInterval`), subdivisiones (negras, corcheas,
  tresillos, semicorcheas), acentos configurables por tiempo, compás 3/4, 6/8, etc.
- **Decisiones:**
  - Modo **sincronizado**: los clics salen del mapa de pulsos (si la banda acelera, el clic también).
  - Modo **independiente**: BPM fijo, sin canción (también lo usa el calentamiento).
  - "Count-in" de 1 compás antes de empezar cualquier loop.

---

## 2. Reconocimiento de audio

### 2.1 Escucha activa por micrófono — dificultad 4
- **Gratis:** pitchy (altura monofónica + claridad), Meyda/Essentia.js (cromagrama, flujo espectral),
  Basic Pitch (polifonía, más pesado).
- **Construyes:** el **verificador**: dado lo esperado (nota o acorde, momento), decide
  `acierto / fallo / no tocado` y devuelve el desvío de tiempo.
- **Decisiones:**
  - **Verificar contra lo esperado**, no transcribir libremente (ver README).
  - Notas sueltas: pitchy con ventana de 2048 muestras (a 48 kHz ≈ 43 ms, suficiente para el
    Mi grave de 82 Hz). Aceptar si está dentro de ±40 cents de la esperada y la claridad > umbral.
  - Acordes: cromagrama promediado en una ventana tras el onset, comparado con plantillas;
    **aprobado** si el acorde esperado es el mejor candidato o casi (margen configurable).
    Exigir "todas las cuerdas" es poco realista con un micrófono; se califica con tolerancia.
  - **Auriculares obligatorios** al tocar con pista: si la pista suena por parlantes, el micrófono
    la oye y "toca por ti". Alternativa con parlantes: restar la señal conocida (cancelación
    de eco) — compleja, se deja para después si hace falta.
  - Prototipar ESTO primero (fase 1 de la hoja de ruta): si no funciona bien con tu guitarra y
    tu micrófono, cambia el alcance de todo lo demás.

### 2.2 Afinador cromático permanente — dificultad 1
- **Gratis:** pitchy.
- **Construyes:** barra superior fija: nombre de nota, cents (−50…+50), aguja/color.
- **Decisiones:**
  - Usa el **mismo flujo de micrófono** que el detector (una sola captura, varios consumidores).
  - Suavizado (mediana de las últimas ~5 lecturas) para que no tiemble.
  - Afinaciones guardadas (estándar, drop D, medio tono abajo); la canción indica cuál necesita.
  - Configurable A4 = 440 Hz (o 432, etc.).

### 2.3 Análisis de precisión rítmica — dificultad 3
- **Gratis:** detección de onsets (flujo espectral; Essentia.js lo trae hecho).
- **Construyes:** emparejar cada onset con la nota esperada más cercana y medir `desvío = onset − esperado`
  (corregido por la latencia calibrada, D7).
- **Decisiones:**
  - Ventanas: |desvío| ≤ 30 ms "perfecto", ≤ 80 ms "bien", > 80 ms "adelantado/atrasado",
    fuera de ±150 ms "no cuenta". Ajustables, y **escaladas con la velocidad** (al 60 % el pulso es más largo).
  - Indicador visual: punto a la izquierda/derecha de la nota en la tab + barra de tendencia
    ("tiendes a adelantarte 25 ms") — la tendencia es más útil que cada nota.

---

## 3. Modos de práctica

### 3.1 Wait mode — dificultad 3
- **Gratis:** alphaTab expone el modelo de la partitura (compases, tiempos, notas) y permite mover
  el cursor y pausar.
- **Construyes:** un **motor de práctica** que recorre los "eventos esperados" (nota o acorde) uno a
  uno: muestra el siguiente, espera verificación positiva, avanza. Sin acompañamiento (silencio) o,
  opcionalmente, con un dron/pedal suave.
- **Decisiones:**
  - Este motor es el **corazón de la app** y lo reutilizan 3.2, 3.3 y 4.x. Diseñarlo independiente
    de la interfaz: entrada = lista de eventos esperados + flujo de detecciones; salida = NoteEvents.
  - En wait mode no se mide timing (no hay pulso), solo acierto y "tiempo de reacción".
  - Para acordes, avanzar cuando el verificador da acierto en 2 ventanas seguidas (evita falsos positivos).

### 3.2 Speed trainer — dificultad 2
- **Gratis:** loop de rango y velocidad de alphaTab/Signalsmith.
- **Construyes:** la regla de progresión.
- **Decisiones (regla por defecto):**
  - Empieza al 60 %. Pasada "limpia" = ≥ 90 % de notas correctas **y** timing medio dentro de ±50 ms.
  - 2 pasadas limpias seguidas → +5 %. 2 pasadas con < 70 % → −5 %. Tope 100 % (o más, como reto).
  - Guardar la velocidad máxima alcanzada por fragmento: al volver otro día se empieza 10 % por debajo.
  - Selección del fragmento: arrastrar sobre compases en la tab o tocar "compases débiles" del heatmap (4.2).

### 3.3 Generador de calentamiento — dificultad 2
- **Gratis:** alphaTab renderiza y reproduce **alphaTex**, un formato de texto de tablatura.
- **Construyes:** generadores que producen alphaTex: escalas (pentatónica, mayor, en posiciones
  aleatorias), arpegios de acordes, cambios de acordes (pares aleatorios de una lista que estés
  aprendiendo), ejercicios cromáticos 1-2-3-4.
- **Decisiones:**
  - Generar texto alphaTex en vez de dibujar ejercicios a mano: así el calentamiento usa *exactamente*
    el mismo motor que las canciones (wait mode, speed trainer, puntuación, heatmap) gratis.
  - Rutina de 5–10 min configurable; semilla aleatoria guardada para poder repetir una rutina.
  - Priorizar los cambios de acorde que más fallas (dato que viene del historial).

---

## 4. Seguimiento

### 4.1 Puntuación — dificultad 2
- **Construyes:** fórmula sobre los NoteEvents de la sesión.
- **Decisiones:**
  - `notas = aciertos / esperadas` (50 %), `ritmo = media de puntuación por desvío` (35 %),
    `limpieza` (15 %).
  - **"Limpieza" es aproximada** y conviene decirlo: se estima con la claridad de pitchy (zumbidos
    y cuerdas apagadas bajan la claridad) y con onsets "extra" no esperados (ruidos, cuerdas al aire
    que no deberían sonar). No es un juicio fiable como el de un profesor.
  - Mostrar el desglose, no solo el número.

### 4.2 Heatmap de errores — dificultad 2
- **Gratis:** alphaTab da las coordenadas de cada compás en pantalla (`boundsLookup`).
- **Construyes:** una capa semitransparente sobre la tab coloreada por tasa de error del compás.
- **Decisiones:**
  - Tasa con **decaimiento temporal** (los intentos recientes pesan más), así el rojo desaparece
    cuando mejoras.
  - Botón "practicar mis 3 peores compases" → crea un loop (con 1 compás de margen antes) en speed trainer.

### 4.3 Grabadora de autoevaluación — dificultad 2
- **Gratis:** MediaRecorder o captura cruda con AudioWorklet.
- **Construyes:** grabar cada intento en segundo plano, guardar los últimos N, reproducir
  "tú solo", "tú + pista" o alternar A/B con la guitarra original separada.
- **Decisiones:**
  - Grabar PCM crudo desde el mismo AudioWorklet (no MediaRecorder) para conocer el desfase exacto
    con la pista y poder alinearla al reproducir.
  - Guardar solo los últimos 10 intentos por canción + los que marques con estrella (el audio ocupa).
  - Mostrar la forma de onda con las marcas de error encima (reutiliza NoteEvents).
