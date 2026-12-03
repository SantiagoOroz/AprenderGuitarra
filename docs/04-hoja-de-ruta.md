# 04 — Hoja de ruta

Principio: **cada fase deja algo que ya usas para practicar**, y lo más incierto (micrófono)
se prueba antes de invertir en lo demás.

## Fase 0 — Probar antes de construir (1 tarde)
- Instalar y probar **ChartPlayer** con una canción convertida: ¿su detección te sirve?
- Pasar 2–3 canciones tuyas por **UVR** / audio-separator: ¿el stem de guitarra se separa bien en tus géneros?
- Abrir una tab tuya en el **playground de alphaTab** (alphatab.net) y probar el editor de sincronía con su MP3.
- **Salida:** decisión firme de seguir con el plan (o basarse en ChartPlayer) y elección de modelo de separación.

## Fase 1 — Prototipo de escucha (el riesgo mayor)
- Página mínima: micrófono → AudioWorklet → pitchy → **afinador (2.2)**.
- Añadir detector de onsets y cromagrama; probar con: notas sueltas, Mi/La/Re/Do/Sol rasgueados.
- Pantalla de **calibración de latencia (D7)**.
- **Criterio de éxito:** ≥ 90 % de notas sueltas y ≥ 80 % de acordes abiertos verificados
  correctamente con tu guitarra acústica y tu micrófono. Si no se llega, evaluar Basic Pitch (plan B) antes de seguir.

**Estado (2026-12-02):** hecha y validada por ti con tu guitarra.

## Estado general (2026-12-02)

| Fase | Estado |
|---|---|
| 1 Escucha | Hecha y validada |
| 2 Reproductor | Hecha: biblioteca (IndexedDB), alphaTab, audio sincronizado, Signalsmith, mezclador, metrónomo, tempo en el navegador, `tools/preparar_cancion.py` |
| 3 Motor de práctica | Hecha: eventos esperados, Espera la nota, timing, puntuación, Dexie, perfil de técnicas |
| 4 Práctica inteligente | Hecha: speed trainer, mapa de errores, puntos débiles, grabadora con comparación |
| 5 Extras | Calentamientos hechos. Pendiente: modo "solo acordes" sin tab, borradores con Basic Pitch y Tauri (descartado: se usa el link, D10) |
| 6 Aprendizaje guiado | Hecho: cambios de acordes 60 s, notas en las cuerdas 6/5, ritmo, repaso espaciado. Pendiente: medidor de bends/slides, notas extra, árbol de habilidades, sesión guiada 10/20/60/10, teoría en contexto, palm mute |

**Siguiente paso (tuyo):** probar con guitarra y auriculares los modos que escuchan (Tocar con la pista,
Espera la nota, Entrenador de velocidad, entrenadores) con una canción tuya. Lo que falle o resulte incómodo
decide qué se ajusta antes de seguir con la Fase 6.

## Fase 2 — Reproductor útil (ya reemplaza a TuxGuitar + Audacity)
- Biblioteca por carpetas (1.1), alphaTab con loop y velocidad (1.2).
- Script `preparar_cancion.py`: stems + beats (1.3, 1.4).
- Reproductor de stems con Signalsmith + mezclador + sincronía con la tab.
- Metrónomo independiente y sincronizado (1.4).
- **Salida:** puedes tocar tus canciones encima de la pista sin guitarra, lento, en loop.

## Fase 3 — Motor de práctica
- Motor de eventos esperados → NoteEvents (ver 3.1).
- **Wait mode (3.1)**, timing (2.3), puntuación básica (4.1).
- Persistencia con Dexie.
- **Perfil de técnicas y dificultad por canción** leído del archivo GP (ver [06-aprendizaje.md](06-aprendizaje.md) §2).

## Fase 4 — Práctica inteligente
- Speed trainer (3.2), heatmap (4.2), "practicar mis peores compases".
- Grabadora de intentos (4.3).

## Fase 5 — Extras
- Generador de calentamiento con alphaTex (3.3).
- Modo "solo acordes" para canciones sin tab.
- Basic Pitch para borradores de tab desde MP3.
- Empaquetar con Tauri (opcional).

## Fase 6 — Aprendizaje guiado (ver [06-aprendizaje.md](06-aprendizaje.md))
- Entrenador de cambios de acordes (60 s, dos acordes) — puede adelantarse: solo usa la Fase 1.
- Medidor de bends y slides en vivo; vibrato; detección de notas extra (cuerdas sin apagar).
- Entrenador de ritmo y de patrones de rasgueo.
- Árbol de habilidades, sugerencia de siguiente canción, repaso espaciado.
- Sesión guiada (calentamiento / técnica / canción / repaso) y teoría en contexto.
- Palm mute y hammer/pull como juicio de técnica (lo más difícil, al final).

## Qué NO hacer (para ahorrar trabajo)
- No escribir un renderizador de tablaturas propio (alphaTab).
- No separar pistas en tiempo real (offline).
- No intentar transcripción libre en vivo (verificar contra lo esperado).
- No hacer cuentas, nube ni sincronización entre dispositivos.
- No construir un editor de tablaturas (TuxGuitar/MuseScore ya existen).
