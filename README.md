# AprenderGuitarra — Documento de decisiones

Proyecto personal (uso propio, no comercial) para practicar guitarra con mis canciones,
con metrónomo, reconocimiento por micrófono y seguimiento de progreso. **Todo gratis.**

> Estado (2026-12-02): Fases 1 a 5 programadas y parte de la 6 (ver [04-hoja-de-ruta.md](docs/04-hoja-de-ruta.md)).
> La app está en [app/](app/) y se usa desde el navegador, con un link de GitHub Pages (decisión D10 en
> [02-arquitectura.md](docs/02-arquitectura.md)). Falta probar con guitarra real los modos que escuchan.

## Veredicto en 3 líneas

1. **No existe una herramienta gratuita que cubra la lista completa.** Las que más se acercan
   (Rocksmith+, Yousician, Moises) son de pago/suscripción o no aceptan tus propios archivos.
   Combinando gratuitas (TuxGuitar + Ultimate Vocal Remover + un afinador) cubres ~40 %, sin
   reconocimiento por micrófono ni modos inteligentes.
2. **Construirlo uno mismo es viable** porque ~70 % del trabajo pesado ya lo resuelven librerías
   gratuitas: **alphaTab** (tablatura + reproducción + loop + velocidad + sincronía con MP3),
   **Demucs / audio-separator** (quitar la guitarra), **Beat This!** (tempo y pulsos del MP3),
   **pitchy / Basic Pitch** (detectar notas), **Signalsmith Stretch** (cambiar velocidad/tono del audio).
3. **Decisión clave:** app **web local en el navegador (TypeScript)** + un **script Python
   offline** que "prepara" cada canción una sola vez (separa pistas, detecta pulsos/acordes).
   Lo que tú construyes es el *motor de práctica*: comparar lo que tocas contra lo que esperas.

## Índice

| Doc | Contenido |
|---|---|
| [01-alternativas.md](docs/01-alternativas.md) | Qué existe hoy y qué cubre de tu lista (matriz función × app) |
| [02-arquitectura.md](docs/02-arquitectura.md) | Decisiones de plataforma, stack y diseño general (con el *por qué*) |
| [03-funciones.md](docs/03-funciones.md) | Las 13 funciones una por una: cómo se haría, con qué, y dificultad |
| [04-hoja-de-ruta.md](docs/04-hoja-de-ruta.md) | Orden de construcción por fases, para tener algo útil pronto |
| [05-riesgos.md](docs/05-riesgos.md) | Lo que puede salir mal (latencia, micrófono, acordes) y cómo mitigarlo |
| [06-aprendizaje.md](docs/06-aprendizaje.md) | Cómo se aprende a tocar bien con tabs, técnicas (h, p, /, b, PM), teoría mínima útil y qué implica para la app |
| [app/](app/) | La app: cómo usarla, cada sección y el mapa del código |
| [tools/](tools/) | Script para separar pistas y detectar pulsos (opcional) |

## La idea que más trabajo ahorra

Tu lista pide "reconocer lo que toco". Eso es difícil en general (transcripción), pero
**tu app casi siempre sabe qué nota o acorde *debería* sonar** (viene de la tablatura).
Entonces el problema cambia de *"¿qué está sonando?"* a *"¿suena esto que espero, y cuándo?"*,
que es **mucho más fácil y robusto**, sobre todo para acordes rasgueados en acústica.
Casi todas las decisiones de este documento se apoyan en eso.
