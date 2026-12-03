# 06 — Cómo se aprende a tocar bien (con tablaturas) y qué implica para la app

Objetivo del usuario: **tocar bien canciones que le gustan leyendo tablaturas**, incluyendo
técnicas (slide `/`, hammer-on `h`, pull-off `p`, bend `b`, palm mute `PM`). No le interesa
componer ni la teoría por sí misma; sí lo que haga falta para tocar esas canciones bien.

Este documento resume cómo suelen enseñar los profesores y los métodos más usados, y lo
convierte en **decisiones para la app**. No es un método cerrado; es una guía para diseñar.

---

## 1. Principios de práctica que funcionan

| Principio | Qué significa en la guitarra | Qué hace la app |
|---|---|---|
| **Práctica deliberada** | Trabajar un fragmento concreto, con un objetivo claro, con feedback inmediato, un poco por encima de tu nivel. Tocar la canción entera una y otra vez *no* es práctica deliberada. | Loops por compás, verificación por micrófono, heatmap → "practica estos 2 compases". |
| **Lento y limpio primero** | Si a velocidad lenta sale con errores, a velocidad real se consolida el error. | Speed trainer que solo sube si la pasada fue limpia (03-funciones 3.2). |
| **Ráfagas (bursts)** | Complemento de lo lento: tocar 2–4 notas a velocidad real y parar. Muchos profesores lo usan para pasajes rápidos, porque el movimiento lento no es idéntico al rápido. | Modo "ráfaga": loops de 1 tiempo a 100 % con pausa. |
| **Fragmentar (chunking)** | Aprender un riff como unidad, luego unir unidades. Unir *hacia atrás* (último fragmento primero) ayuda a que el final no sea siempre lo más flojo. | Secciones de la canción como unidades; opción "encadenar hacia atrás". |
| **Práctica espaciada** | Varias sesiones cortas rinden más que una larga; repasar lo ya aprendido a intervalos crecientes evita olvidarlo. | Cola de repaso tipo Anki para fragmentos y canciones (ver §6). |
| **Mezclar (interleaving)** | Alternar ejercicios/fragmentos en vez de repetir uno solo 30 min. | Calentamiento y sesiones que rotan fragmentos. |
| **El ritmo manda** | Una nota equivocada a tiempo suena mejor que la correcta a destiempo. Es el punto débil típico de quien aprende solo con tabs. | Timing siempre visible; entrenador de ritmo (§5). |
| **Sonido limpio y silenciar cuerdas** | Tocar bien también es que *no suene* lo que no debe: cuerdas apagadas con la mano izquierda/derecha. Casi nadie lo practica a propósito. | Detección de "notas extra" que no están en la tab (§4). |
| **Conocer la canción de oído** | Escucharla muchas veces antes y mientras se aprende; la tab dice dónde, el oído dice cómo. | Escuchar la guitarra aislada (stem) del fragmento antes de tocarlo. |
| **Grabarse** | Al tocar no te oyes bien; al escucharte después sí. | Grabadora de intentos (4.3). |
| **Cuidar el cuerpo** | Tensión excesiva, sesiones largas sin pausa → dolor de muñeca/tendones. | Recordatorio de pausa cada ~25 min; nada de "rachas" que empujen a sobre-practicar. |

Estructura de sesión que proponen muchos profesores (adaptable):
**calentamiento 10 % → técnica 20 % → canción/fragmentos 60 % → repaso 10 %**.
Decisión: la app ofrece esta sesión armada automáticamente, pero cada parte se puede saltar.

---

## 2. Progresión de habilidades para tocar canciones con tab

El orden importa: cada nivel desbloquea un tipo de canciones. No hace falta terminar un nivel
para tocar canciones; la app usa esto para **sugerir qué canciones están a tu alcance**.

| Nivel | Habilidades | Abre la puerta a… |
|---|---|---|
| **0. Base** | Postura, afinar, leer tab (cuerdas, trastes), púa alternada básica, contar 1-2-3-4 | Melodías simples de una cuerda |
| **1. Acordes abiertos** | Em, E, Am, A, D, G, C, Dm; **cambios de acorde** fluidos; rasgueos en negras y corcheas | La mayoría de canciones acústicas/pop sencillas |
| **2. Riffs y rock básico** | Power chords, **palm mute (PM)**, riffs de una cuerda, silenciar cuerdas, púa alternada a tempo | Rock/punk/metal sencillo |
| **3. Legato y movimiento** | **Hammer-on (h)**, **pull-off (p)**, **slide (/ \\)**, **cejilla** (F, Bm — la gran barrera), semicorcheas, síncopas | Casi todo rock/pop; riffs con adornos |
| **4. Expresión** | **Bend (b)** afinado (½ tono y 1 tono), release (r), pre-bend (pb), vibrato (~), escala pentatónica en "cajas", tresillos | Solos de rock/blues |
| **5. Avanzado (según tus canciones)** | Velocidad, armónicos, tapping (t), sweep, tremolo picking | Solos rápidos, metal |

**Decisión clave:** **perfil de técnicas por canción.** Los archivos Guitar Pro guardan cada técnica
como dato estructurado (no como texto), y alphaTab las expone en su modelo: slide, hammer/pull,
bend (con su curva), palm mute, vibrato, nota muerta, armónicos, tapping, let ring, etc.
La app puede leer una canción y decir:
> *"Esta canción usa: power chords, PM (40 % de las notas), 3 bends de 1 tono, semicorcheas a 140 BPM.
> Te faltan: bends (nunca practicados)."*

Con eso:
- **Dificultad estimada** de cada canción de tu biblioteca → ordenarlas de fácil a difícil.
- **"Qué practicar antes de esta canción"** → ejercicios de técnica generados (alphaTex) con esas técnicas.
- Es fácil de implementar (solo recorrer el modelo de alphaTab) y aporta mucho.

---

## 3. Notación de tablatura que hay que dominar

| Símbolo | Técnica | Detectable por micrófono (ver §4) |
|---|---|---|
| `h` | Hammer-on | Notas y tiempo: sí. Que fue ligado y no púa: aproximado |
| `p` | Pull-off | Igual que hammer-on |
| `/` `\` | Slide arriba/abajo | Sí: la altura se desliza sin nuevo ataque |
| `b` (`b½`, `b1`, `bfull`) | Bend | **Sí, y muy útil**: se mide si llegaste a la altura correcta |
| `r` / `pb` | Release / pre-bend | Sí (curva de altura) |
| `~` | Vibrato | Sí (oscilación de altura: velocidad y amplitud) |
| `PM` / `P.M.----` | Palm mute | Aproximado (sonido corto y opaco); requiere calibrar con tu guitarra |
| `x` | Nota muerta / ghost | Aproximado (ataque sin altura definida) |
| `<12>` | Armónico natural | Sí (altura muy aguda y pura) |
| `t` | Tapping | Notas y tiempo sí; técnica no |
| `let ring` | Dejar sonar | Sí (comprobar que las notas siguen sonando) |
| Ritmo (plicas bajo los números) | Duración de cada nota | Es **lectura**, no detección: ver §5 |

Muchas tabs de texto (las de páginas web en `.txt`) **no tienen ritmo**; las de Guitar Pro sí.
Decisión: priorizar archivos Guitar Pro; las de texto solo sirven para modo "acordes".

---

## 4. Qué puede juzgar la app de cada técnica (decisiones)

Regla general: **primero se valida nota + tiempo para todo**; el juicio de la técnica en sí se
agrega por etapas, empezando por lo que más ayuda y mejor se detecta.

| Prioridad | Técnica | Cómo | Dificultad |
|---|---|---|---|
| 1 | **Bend** | Seguir la altura de la nota (pitchy cada ~10 ms) y comparar el pico con el objetivo (+1 o +2 semitonos, ±20 cents). Mostrar un **"medidor de bend"** en vivo. Los bends desafinados son uno de los errores más comunes y más audibles. | 2 |
| 2 | **Slide** | Curva de altura continua entre nota inicial y final sin un ataque nuevo en medio (flujo espectral bajo). | 2 |
| 3 | **Notas extra / cuerdas sin apagar** | El cromagrama muestra clases de nota que la tab no tiene → "suena algo que no debería". | 3 |
| 4 | **Vibrato** | Oscilación de altura: velocidad (Hz) y amplitud (cents); feedback de "parejo / irregular". | 2 |
| 5 | **Hammer-on / pull-off** | Validar la secuencia de notas y el tiempo. Diferenciar de púa: ataque más suave (menos energía en agudos al inicio). Al principio **no** se juzga, solo se acepta. | 3–4 |
| 6 | **Palm mute** | Decaimiento corto + menos agudos (centroide espectral) comparado con tu propia nota sin mutear. Requiere una **calibración** (grabar 5 notas con y sin PM). En acústica se usa menos. | 4 |

Implicación para el código de la Fase 1: el detector de altura ya debe poder funcionar en
**modo continuo** (curva de altura a lo largo del tiempo), no solo "una lectura por nota". El
prototipo actual lo permite (analiza cada 1024 muestras); bends y slides se agregan sobre eso.

---

## 5. Teoría musical: solo la que sirve para tocar

Criterio: se incluye algo solo si **sin eso tocas peor tus canciones** o te cuesta leer sus tabs.
Se enseña **en contexto** (cuando una canción lo necesita), no como curso.

| Prioridad | Tema | Por qué te sirve para tocar | En la app |
|---|---|---|---|
| **1** | **Leer ritmo** (negras, corcheas, semicorcheas, silencios, tresillos, ligaduras, contar "1 y 2 y") | Es la mayor carencia de quien aprende con tabs: sabes *dónde* poner los dedos pero no *cuándo*. | **Entrenador de ritmo**: ves el ritmo, lo tocas en una cuerda al aire (o lo palmeas cerca del micrófono), la app mide timing. Lectura del ritmo en la tab de Guitar Pro (no hace falta partitura). |
| 2 | **Patrones de rasgueo** | Las canciones acústicas se sostienen en el rasgueo. | Ejercicios de rasgueo con metrónomo; la app mide timing de cada golpe (la dirección arriba/abajo es difícil de detectar: se deja fuera). |
| 3 | **Formas de acordes y cifrado** (mayor, menor, 7, sus, power chord, cejilla con forma de E y de A) | Leer "Bm7" en una canción y saber tocarlo. | Diccionario de acordes con diagrama + "acorde del día" en el calentamiento. |
| 4 | **Nombres de notas en las cuerdas 6 y 5** | Para ubicar cejillas y power chords ("power chord en La" → traste 5). | Mini-juego de 1 min: aparece una nota, tócala en la 6.ª o 5.ª cuerda (usa el verificador de notas ya hecho). |
| 5 | **Capo, transposición y afinaciones** (Drop D, medio tono abajo) | Muchas canciones están en otra afinación; si no, nada coincide. | La canción indica su afinación; el afinador la usa; aviso si no estás afinado así. |
| 6 | **Pentatónica en "cajas"** (solo si te gustan los solos) | Los solos se memorizan mejor como recorridos dentro de una caja. | Ejercicios generados; mostrar en qué caja está cada solo. |
| — | Armonía, modos, composición, lectura de partitura clásica | No mejora directamente tocar tus canciones con tab. | **Fuera de alcance.** |

---

## 6. Decisiones para la app (resumen)

1. **Perfil de técnicas y dificultad por canción** a partir del archivo GP (§2). → *Fase 3*, barato.
2. **Árbol de habilidades** (niveles 0–5): se marca una técnica como "dominada" cuando la tocas
   limpio en ejercicios y en canciones. Sugiere la siguiente canción y la siguiente técnica.
3. **Entrenador de cambios de acordes**: dos acordes, alternar 60 s, contar cambios correctos
   (usa el verificador de acordes de la Fase 1). Es un método muy usado y fácil de implementar.
4. **Medidor de bends y slides en vivo** (§4). → después del motor de práctica.
5. **Entrenador de ritmo** (§5, prioridad 1).
6. **Repaso espaciado**: cada fragmento aprendido entra en una cola de repaso (1, 3, 7, 14, 30 días);
   si fallas, el intervalo vuelve a empezar.
7. **Sesión guiada** con la estructura 10/20/60/10 y recordatorio de pausas.
8. **Teoría en contexto**: avisos cortos cuando una canción usa algo nuevo
   ("esta canción usa cejilla en el traste 7 — es la forma de E: ver diagrama").

Estas funciones se agregan como **Fase 6 — Aprendizaje guiado** en la hoja de ruta, salvo el perfil de
técnicas, que entra en la Fase 3 porque es barato y alimenta todo lo demás.
