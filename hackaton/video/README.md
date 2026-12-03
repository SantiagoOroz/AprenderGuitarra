# Vídeo de la demo (Slay Hacks 2026)

`TabbitHop-SlayHacks.mp4` (2:00, 1920×1080, no se sube al repo: subirlo a YouTube o Devpost).

Es la app real manejada por Playwright, con voz en off (Microsoft Edge TTS, `es-AR-TomasNeural`).
**Simulado:** en el modo Espera, la "guitarra" es un sonido sintetizado que se entrega a la app
como si fuera el micrófono (`fake_guitar.js`). Lo dice el cartel final del vídeo.

## Guion
El texto de cada parte está en `guion.json` (sirve también para narrarlo en vivo).

## Regenerarlo
Con la app corriendo (`npm run dev` en `app/`) y un perfil de navegador nuevo:

```powershell
$perfil = "$env:TEMP\tabbithop-demo"
python seed.py http://localhost:5173/ $perfil    # agrega canciones incluidas
python seed2.py $perfil http://localhost:5173/  # dos intentos en modo Espera (datos para Hoy y Progreso)
python tts.py                                    # voz en off -> build/*.mp3
python record.py $perfil http://localhost:5173/  # graba la app -> build/frames
python assemble.py                               # arma el MP4 (necesita un ffmpeg con libx264)
```

