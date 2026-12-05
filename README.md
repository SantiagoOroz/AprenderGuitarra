<div align="center">

<img src="docs/img/banner.svg" alt="TabbitHop: learn your songs, one little hop at a time" width="100%">

<br>

[![License: MIT](https://img.shields.io/badge/license-MIT-FF7A2F?style=for-the-badge)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](app/tsconfig.json)
[![Runs in your browser](https://img.shields.io/badge/runs%20in-your%20browser-3CCB8D?style=for-the-badge)](#privacy)
[![No backend](https://img.shields.io/badge/backend-none-1E2A4A?style=for-the-badge)](#privacy)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-FFD166?style=for-the-badge&labelColor=1E2A4A)](CONTRIBUTING.md)

**A free guitar coach that listens while you play.**
Bring your own songs. TabbitHop tells you which chord you missed, which bar trips you up, and what to practice next.

[Quick start](#quick-start) · [How it works](#how-it-works) · [Honest numbers](#honest-numbers-and-where-you-can-help) · [Contributing](CONTRIBUTING.md)

</div>

---

## Why

Learning guitar alone means practicing blind. You repeat a song, but you never know which bar keeps tripping you up, which note rang false, or whether you are actually improving. A teacher would tell you. Most of us do not have one.

TabbitHop is that teacher's ear, running entirely in your browser: **it shows you what to play, listens, and gives feedback in real time.** Hop, the rabbit, plans a short route every day (warm up, change chords, review, play), one little hop at a time.

> The interface is in Spanish today. An English translation is one of the [open invitations](#honest-numbers-and-where-you-can-help) below.

## See it in action

<table>
<tr>
<td width="50%"><img src="docs/img/hoy.jpg" alt="Today: the daily route planned by Hop"><br><sub><b>Today.</b> A four-jump route: warm-up, chord changes, review, your song.</sub></td>
<td width="50%"><img src="docs/img/canciones.jpg" alt="Songs ordered by difficulty"><br><sub><b>Songs.</b> Every song is scored 1 to 10 from its chords. Bring any chord sheet, tab or audio.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/img/espera.jpg" alt="Wait Mode listening to a chord"><br><sub><b>Wait Mode.</b> It shows the chord, listens, and only moves on when it hears you play it right. Play the wrong one and it says what it heard.</sub></td>
<td width="50%"><img src="docs/img/progreso.jpg" alt="Progress with a heat map of the bars where you stumble"><br><sub><b>Progress.</b> Score over time and a heat map of the bars where you stumble, with a one-tap practice shortcut.</sub></td>
</tr>
</table>

## What it does

- **Listens and reacts.** Wait Mode, speed trainer, chord-change and rhythm trainers, all verified against your microphone.
- **Your songs, not a fixed catalog.** Import Guitar Pro / MusicXML / alphaTex tabs, audio files, Cifra Club chord sheets, or a folder of separated stems.
- **Automatic easy version.** Too hard? It rebuilds the song with open chords only, adding a capo where that saves you a barre.
- **Difficulty from the music itself.** A 1 to 10 score computed from the chords in each song.
- **Practice what matters.** Spaced repetition, a per-bar error heat map, and "practice bars 3 to 4" shortcuts.
- **Slow it down without chipmunks.** 25 to 150 % speed and plus or minus 6 semitones of pitch, with a time-stretch that keeps the sound natural.
- **Private by design.** No account, no server, no upload.

## How it works

```
 guitar ──► microphone ──► Web Audio ──┬─► pitch detection   (McLeod method)   ─► note, Hz, cents
                                       ├─► chromagram        (12 pitch classes) ─► chord match
                                       └─► onset detection   (spectral flux)   ─► "you strummed now"
                                                          │
 tab / chord sheet ──► what SHOULD sound at this beat ────┴─► compare ─► score, feedback, heat map
```

The key idea that keeps this tractable: transcribing arbitrary audio is hard, but **the app almost always knows what should be playing** (it comes from the tab or chord sheet). So the problem changes from *"what is sounding?"* to *"is the expected thing sounding, and when?"*, which is far easier and far more robust. More in [docs/02-arquitectura.md](docs/02-arquitectura.md).

| Piece | What it does | Where |
|---|---|---|
| Pitch detection | Single notes, within a few cents | [`app/src/dsp/pitch.ts`](app/src/dsp/pitch.ts) |
| Chromagram chords | Scores each candidate chord against the pitch-class energy | [`app/src/dsp/chroma.ts`](app/src/dsp/chroma.ts) |
| Onset detection | Detects strums and note attacks | [`app/src/dsp/onset.ts`](app/src/dsp/onset.ts) |
| Noise gate and hum filter | Opens on real playing, rejects room noise and mains hum | [`app/src/dsp/gate.ts`](app/src/dsp/gate.ts), [`filters.ts`](app/src/dsp/filters.ts) |
| Matcher and scoring | Compares what you played with what was expected | [`app/src/practice/`](app/src/practice) |
| Error heat map | Weighted per-bar error rate, recent attempts count more | [`app/src/practice/heatmap.ts`](app/src/practice/heatmap.ts) |
| Offline song prep (optional) | Demucs separates guitar, vocals, drums, bass, piano; Beat This! finds beats and bars | [`tools/`](tools) |

Everything in the table except the optional song-prep script runs live in the browser.

## Honest numbers, and where you can help

Open source should be honest about itself, so these come straight from the app's own verification export (141 trials: single notes and chords played through the diagnostics screen). They are not marketing.

| Measure | Result | Reading |
|---|---|---|
| Pitch error on detected notes | **median 7 cents** | Pitch tracking is accurate when it hears the note |
| Input latency | **32 ms** | Good enough for live feedback |
| Signal-to-noise | **44.8 dB**, 6 of 6 strings detected | Clean signal chain |
| Single notes detected | **71 %** (48 of 68) | Every one of the 20 misses was a *timeout* (silence), never a wrong pitch |
| Chords recognized (top 1) | **41 %** (30 of 73) | The weak spot, and the biggest opportunity |
| Weakest chord | **D: 25 %** (3 of 12) | Most often heard as G (5 of 12 tries) |
| Right chord ranked 7th of 9 or worse | **22 of 73 trials** | Not near misses: the template match is off |

> **Caveat.** These measurements went through a virtual microphone, not an acoustic guitar in a real room. Real-guitar results are still pending, which is exactly the third invitation below.

### Three places to make a real difference

1. **Smarter chord templates** ([`chroma.ts`](app/src/dsp/chroma.ts)). Chord recognition is the bottleneck. Ideas: voicing-aware templates for open chords, harmonic weighting, a better D versus G separation (they share D, G and B), temporal smoothing across a strum.
2. **An adaptive noise gate** ([`gate.ts`](app/src/dsp/gate.ts), [`onset.ts`](app/src/dsp/onset.ts)). All 20 missed notes were silences: soft attacks never opened the gate. Adapt the threshold to the player's dynamics and the room floor.
3. **A real-guitar test corpus** ([`app/tests/`](app/tests)). Record acoustic and electric guitars, in different rooms and with different microphones, then replay them through the DSP tests. See [CONTRIBUTING.md](CONTRIBUTING.md) for how recordings are used.

Also open: **English UI** (strings are in Spanish today), more built-in songs, and a mobile layout (the design is desktop-first).

You can regenerate the table above on your own guitar: *Micrófono y calibración* runs the same trials and exports the JSON.

## Quick start

You need Node.js 20 or newer and Chrome or Edge.

```bash
git clone https://github.com/SantiagoOroz/AprenderGuitarra.git
cd AprenderGuitarra/app
npm install
npm run dev        # open http://localhost:5173
```

First run, once: open **Micrófono y calibración**, run the diagnostic and then the latency calibration. Use headphones when playing along with a backing track, otherwise the microphone hears the track and "plays for you".

```bash
npm test           # unit tests (Vitest)
npm run build      # type-check and production build
```

Full usage guide, every section of the app, and the Cifra Club import flow: [app/README.md](app/README.md).

## Project layout

```
app/                the web app (TypeScript + Vite)
  src/dsp/          pitch, chroma, onset, gate, filters, diagnostics
  src/practice/     matcher, scoring, heat map, trainers, spaced repetition
  src/music/        notes, chords, strumming patterns
  src/library/      tab, audio and Cifra Club import, song difficulty
  src/ui/           views and components
  tests/            Vitest suites
tools/              optional offline song preparation (Demucs + Beat This!)
docs/               design decisions, alternatives, architecture, roadmap, risks
marca/              brand explorations
```

## Built on

[alphaTab](https://github.com/CoderLine/alphaTab) (tab rendering and playback) ·
[pitchy](https://github.com/ianprime0509/pitchy) (McLeod pitch detection) ·
[Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (time and pitch shifting) ·
[Dexie](https://dexie.org) (IndexedDB) ·
[Demucs](https://github.com/adefossez/demucs) and [Beat This!](https://github.com/CPJKU/beat_this) (offline song prep) ·
[Vite](https://vite.dev) and [Vitest](https://vitest.dev).
Check each project's license; the bundled SoundFont has its own in [`app/public/soundfont/`](app/public/soundfont).

## Privacy

Your songs, attempts and recordings live in your browser's IndexedDB. Audio from the microphone is analysed on your device and is never uploaded. There is no backend, no account and no analytics.

## Known limitations

- Chord recognition is the weakest part (see the numbers above).
- Accuracy has only been measured through a virtual microphone so far.
- The interface is Spanish only, and the layout is designed for desktop.
- Included demo songs are covers and tabs bundled for demonstration; bring your own for anything else.

## License

[MIT](LICENSE). Songs, tabs and audio you import remain the property of their authors and never leave your browser.
