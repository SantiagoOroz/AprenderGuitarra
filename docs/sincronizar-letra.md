# Sincronizar la letra con la canción

Cómo dejar la letra de una canción incluida sincronizada, sílaba por sílaba, con la grabación de referencia.

## Qué necesitas

- **La letra**, en orden y separada por secciones (Primera Parte, Puente, Estribillo…). Puedes leerla tú mismo en la página de la canción de Cifra Club (la misma URL que figura en `app/src/library/builtin/cifras.ts`). Abre la página con el navegador o con WebFetch, copia la letra solo para tu trabajo y no la subas al repositorio.
- **La grabación de referencia**: el mp3 que suena con «Escuchar la canción». Va en `app/public/audio/`.
- **Python** con `openai-whisper` (modelo `small`, ya descargado en `~/.cache/whisper`).
- **ffmpeg** (para convertir el audio a WAV de 22 050 Hz si hace falta).

## Pasos

1. **Partir la letra por versos.** Un verso por línea, con su sección. No cambies el texto: la app lo muestra tal cual.

2. **Obtener los tiempos de cada palabra.** Ejecuta Whisper sobre la grabación con `word_timestamps=True`, idioma `es` y `condition_on_previous_text=False`. Guarda `(inicio, fin, palabra)` en un JSON.
   - Whisper se equivoca en los estribillos repetidos («fuego fuego…»). Para esos tramos no confíes en la transcripción: usa una plantilla con tiempos fijos y revísalos a mano en el espectrograma.

3. **Alinear las palabras de la letra con las transcritas.** Para cada sección, busca la mejor correspondencia de palabras (programación dinámica, como `difflib`). Las palabras que no se encuentran se reparten de forma uniforme entre las vecinas que sí se encontraron. El resultado es un inicio y un fin por palabra, en segundos.

4. **Repartir cada palabra en sílabas.** Divide por grupos de vocales (los hiatos se separan, los grupos consonánticos como `pr`, `bl`, `ch` o `ll` no se parten). Reparte el tiempo de la palabra entre sus sílabas según el número de vocales de cada una.

5. **Convertir a pulsos.** La app usa pulsos (negras) desde el inicio de la canción: `pulsos = (segundos − offset) × 2` a 120 BPM. El offset es el del primer compás, en `app/src/library/builtin/audio.ts` (170 ms para Fuego).

6. **Guardar el archivo.** Escribe `app/src/library/builtin/<cancion>Lyrics.ts` con la forma `[texto, [[inicio, fin], …]]` por verso, y regístralo en `app/src/library/builtin/lyricTiming.ts`.

7. **Comprobar.** Corre `npx vitest run`. El test de `tests/karaoke.test.ts` verifica que los tiempos sean crecientes y que las sílabas no se pisen. Después abre la canción en la app, activa «Escuchar la canción» y mira el relleno en las frases que cambian.

## Errores conocidos en Fuego

- **En la primera Parte, entre el tercer verso y el cuarto, la app no muestra el silencio de la grabación.** Cada verso se alinea por separado y la duración de cada palabra se recorta. Luego la frase siguiente se muestra desde antes de que empiece a cantarse, así que el hueco real desaparece. Corrección: no recortar el final de la última palabra de la frase al siguiente inicio, y empezar el deslizamiento solo cuando la frase anterior ya terminó.
- **En la primera vez de la Primera Parte, entre el verso del compás 18 y el siguiente, pasa lo mismo.** La grabación tiene una pausa de unos 2 s. Hay que respetarla y no llenar el hueco.
- **Los estribillos («Fuego», «Estamos enfermos», «Perdónennos») salen de una plantilla**, no de la transcripción. Revísalos cuando la pauta de la grabación cambie.

## Idea general

La letra no tiene que sincronizarse con la hoja de acordes, sino con lo que se oye. La hoja solo dice qué compás es; los tiempos de cada sílaba salen de la grabación.
