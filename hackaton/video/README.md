# Demo video (2:27, English)

`TabbitHop-SlayHacks.mp4` is generated and not committed (see `.gitignore`). Everything that makes it lives in `src/`.

**What is real and what is simulated**
- The app footage is the real app driven by Playwright, with an on-screen cursor and captions.
- In Wait Mode the "guitar" is a synthesized sound delivered to the app as the microphone (`fake_guitar.js`). The closing card of the video says so.
- Narration: Microsoft Edge TTS (`en-US-AndrewNeural`). Music: an original track synthesized by `src/music.py` (Karplus-Strong guitar over a C, G, Am, F progression). No samples and no third-party music.
- The numbers in the open-source scene come from the app's own verification export.

## Rebuild

Needs Python 3.11+ with `playwright`, `edge-tts`, `numpy`, `scipy`, `pillow`; Chrome; and an ffmpeg with libx264 (`winget install Gyan.FFmpeg`).
The Slay Hacks logo is not stored in the repo: download the event thumbnail from the Devpost page to `assets/slayhacks-logo.png`.

```powershell
cd app; npm run dev                                            # app on http://localhost:5174
cd ..\hackaton\video\src
$p = "$env:TEMP\tabbithop-demo"
python seed_progress.py $p http://localhost:5174/              # needs a profile that already has songs and attempts
python tts.py                                                  # narration -> build/*.mp3
python render_mg.py intro                                      # motion graphics: intro slay problem tech oss outro (and `badge`)
python record2.py $p http://localhost:5174/                    # app in use -> build/app
python music.py                                                # soundtrack + voice mix -> build/mix.wav
python assemble.py                                             # -> ../TabbitHop-SlayHacks.mp4
```

`script.json` holds the narration; scene timings are in `music.py` (`ORDER`).
