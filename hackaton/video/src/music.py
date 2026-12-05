"""Original soundtrack + voice mix. Karplus-Strong guitar, pad, bass, soft drums. No samples, no third-party music.
Writes build/mix.wav and build/timeline_final.json. usage: python music.py"""
import json, subprocess, wave
from pathlib import Path
import numpy as np
from scipy.signal import lfilter, resample_poly, butter, sosfilt

H = Path(__file__).parent; B = H / 'build'
SR = 44100; XF = 0.4
ORDER = [('intro', 9.5, None), ('slay', 6.2, 's2_slay'), ('problem', 15.2, 's3_problem'), ('meet', 15.2, 's4_meet'),
         ('songs', 16.8, 's5_songs'), ('wait', 15.5, 's6_wait'), ('tech', 17.4, 's7_tech'),
         ('progress', 9.6, 's8_progress'), ('oss', 31.6, 's9_oss'), ('outro', 13.6, 's10_outro')]
LEAD = {'slay': 1.3}
start = {}; t = 0.0
for i, (n, d, v) in enumerate(ORDER):
    start[n] = t; t += d - (XF if i < len(ORDER) - 1 else 0)
TOTAL = t
vdur = lambda f: float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(B / f'{f}.mp3')], capture_output=True, text=True).stdout)
voice_at = {v: start[n] + LEAD.get(n, 0.6) for n, d, v in ORDER if v}
json.dump({'start': start, 'total': TOTAL, 'voice_at': voice_at, 'order': ORDER}, open(B / 'timeline_final.json', 'w'))
N = int((TOTAL + 1.5) * SR)
rng = np.random.default_rng(3)

def ks(midi, dur, vel=1.0, bright=0.5, osr=4):
    f = 440 * 2 ** ((midi - 69) / 12); s2 = SR * osr
    L = int(round(s2 / f - 0.5)); n = int(dur * s2)
    x = np.zeros(n); e = rng.uniform(-1, 1, L)
    for _ in range(int(2 + (1 - bright) * 6)): e = (e + np.roll(e, 1)) / 2  # darker = more smoothing
    x[:L] = e
    a = np.zeros(L + 2); a[0] = 1; a[L] = a[L + 1] = -0.5 * 0.9985
    y = lfilter([1], a, x); y = resample_poly(y, 1, osr)
    k = min(len(y), int(0.02 * SR)); y[:k] *= np.linspace(0, 1, k)
    fo = int(min(len(y), 0.25 * SR)); y[-fo:] *= np.linspace(1, 0, fo)
    return y / (np.max(np.abs(y)) + 1e-9) * vel
_cache = {}
def note(m, d, v=1.0, b=0.5):
    key = (m, round(d, 2), b)
    if key not in _cache: _cache[key] = ks(m, d, 1.0, b)
    return _cache[key] * v
mixL = np.zeros(N); mixR = np.zeros(N)
def put(buf, y, at, pan=0.5):
    i = int(at * SR)
    if i >= N: return
    y = y[:N - i]
    mixL[i:i + len(y)] += y * (1 - pan) * 1.4; mixR[i:i + len(y)] += y * pan * 1.4
def putlayer(y, at, g=1.0): put(None, y * g, at, 0.5)

CH = {'C': [48, 52, 55, 60, 64, 67], 'G': [43, 47, 50, 55, 59, 62], 'Am': [45, 52, 57, 60, 64, 69], 'F': [41, 48, 53, 57, 60, 65]}
PROG = ['C', 'G', 'Am', 'F']; BPM = 100; BEAT = 60 / BPM; BAR = 4 * BEAT; EIGHTH = BEAT / 2
def lvl(tt, pts):  # piecewise-linear gain over time from [(t,g),...]
    ts, gs = zip(*pts); return float(np.interp(tt, ts, gs))
S = start
guitar = [(0, 0), (S['intro'] + 4.4, 0), (S['intro'] + 4.6, .9), (S['slay'], .95), (S['problem'], .6), (S['problem'] + 11, .6), (S['meet'], .75), (S['oss'] - 1, .65), (S['oss'], .55),
          (S['outro'] - 1, .55), (S['outro'], .95), (S['outro'] + 11, .9), (TOTAL, .7)]
rhythm = [(0, 0), (S['slay'] - .3, 0), (S['slay'], 1), (S['problem'] - .2, 1), (S['problem'], 0), (S['problem'] + 11.2, 0), (S['meet'] - .3, 0), (S['meet'], .8), (S['oss'], .6), (S['outro'] - .3, .6), (S['outro'], 1), (S['outro'] + 10.5, 1), (S['outro'] + 11, 0)]
pad = [(0, 0), (1, .5), (S['intro'] + 4.5, 1), (S['slay'], .7), (S['problem'], .8), (S['meet'], .5), (S['outro'], .9), (TOTAL - 1.5, .9), (TOTAL, 0)]

# --- timeline of bars (start aligned to intro impact so the groove lands on the logo hop)
T0 = S['intro'] + 4.5
nbars = int((TOTAL - T0) / BAR) + 2
for b in range(nbars):
    tb = T0 + b * BAR; ch = PROG[b % 4]; v = CH[ch]
    g = lvl(tb, guitar)
    if g > 0.02:
        pat = [0, 2, 3, 4, 2, 3, 4, 3]
        for k, ix in enumerate(pat):
            tt = tb + k * EIGHTH + rng.uniform(-.006, .006)
            putlayer(note(v[ix], 1.6, 0.5 * (1.0 if k % 4 == 0 else .75), .55), tt, g * lvl(tt, guitar) / max(g, 1e-6))
    r = lvl(tb, rhythm)
    if r > 0.02:
        # bass
        putlayer(note(v[0] - 12 if v[0] > 40 else v[0], 1.1, .9, .15), tb, r * .75)
        putlayer(note(v[0] - 12 if v[0] > 40 else v[0], .6, .7, .15), tb + 2 * BEAT, r * .6)
        # kick on 1 & 3, shaker on offbeats
        for kk in (0, 2):
            tt = tb + kk * BEAT; n = int(.28 * SR); x = np.arange(n) / SR
            kick = np.sin(2 * np.pi * (52 * x + 70 * (1 - np.exp(-x * 30)) / 30 * 30 * 0 + 90 * np.exp(-x * 28) / 28 * 0)) * 0
            ph = 2 * np.pi * np.cumsum(46 + 110 * np.exp(-x * 32)) / SR
            kick = np.sin(ph) * np.exp(-x * 11); putlayer(kick, tt, r * .55)
        for k in range(8):
            tt = tb + k * EIGHTH; n = int(.07 * SR)
            noise = rng.uniform(-1, 1, n) * np.exp(-np.arange(n) / SR * 60)
            sos = butter(2, 6000, 'hp', fs=SR, output='sos'); noise = sosfilt(sos, noise)
            putlayer(noise, tt + EIGHTH * (0.0 if k % 2 else 0.0), r * (.2 if k % 2 else .1))
    # pad: sustained triad, soft
    pg = lvl(tb, pad)
    if pg > .02:
        n = int((BAR + .8) * SR); x = np.arange(n) / SR; env = np.minimum(1, x / .8) * np.minimum(1, (n / SR - x) / .8)
        y = np.zeros(n)
        for m in (v[1], v[2], v[3]):
            f = 440 * 2 ** ((m + 12 - 69) / 12)
            for dt in (-.0025, 0, .0025): y += np.sin(2 * np.pi * f * (1 + dt) * x) + .3 * np.sin(4 * np.pi * f * (1 + dt) * x)
        putlayer(y * env * .045, tb - .4, pg)

# --- intro: pluck on strings at 1.0, riser, impact at 4.5, whoosh at wordmark
for k, m in enumerate(CH['C'][:5]): putlayer(note(m, 2.5, .55, .5), 1.0 + k * .035, .9)
def noise_sweep(dur, f0, f1, g):
    n = int(dur * SR); x = rng.uniform(-1, 1, n); out = np.zeros(n); seg = 2048
    for i in range(0, n - seg, seg):
        fc = f0 * (f1 / f0) ** (i / n); sos = butter(2, [max(80, fc * .6), min(SR / 2 - 100, fc * 1.4)], 'bp', fs=SR, output='sos'); out[i:i + seg] = sosfilt(sos, x[i:i + seg])
    return out * np.linspace(0, 1, n) ** 2 * g
putlayer(noise_sweep(1.5, 400, 6000, .55), 3.0, 1.0)
x = np.arange(int(1.6 * SR)) / SR
boom = np.sin(2 * np.pi * np.cumsum(38 + 90 * np.exp(-x * 9)) / SR) * np.exp(-x * 2.3)
putlayer(boom, 4.5, 1.2)
crash = sosfilt(butter(2, 3000, 'hp', fs=SR, output='sos'), rng.uniform(-1, 1, int(2.2 * SR))) * np.exp(-np.arange(int(2.2 * SR)) / SR * 2.2)
putlayer(crash, 4.5, .35)
for k, m in enumerate(CH['C'] + [72]): putlayer(note(m, 3.0, .6, .75), 4.5 + k * .022, 1.0)
putlayer(noise_sweep(.9, 8000, 1500, .4)[::-1], S['intro'] + 4.7, 0.7)   # tail whoosh for wordmark
# slay card hit
putlayer(boom, S['slay'], .5)
for k, m in enumerate(CH['G']): putlayer(note(m, 2.2, .45, .7), S['slay'] + k * .03, .8)
# transition hits at scene changes
for n_ in ['problem', 'meet', 'tech', 'oss']:
    putlayer(noise_sweep(.7, 600, 5000, .25), S[n_] - .6, 1.0)
# problem: a few hesitant notes -> tension
for k, tt in enumerate([4.3, 6.6, 8.1]):
    putlayer(note(61 - k * 2, 1.2, .5, .3), S['problem'] + tt, .7)
# final chord
tend = S['outro'] + .6 + vdur('s10_outro') - 0.25
for k, m in enumerate(CH['C'] + [72, 76]): putlayer(note(m, 3.4, .55, .8), tend + k * .028, 1.0)
putlayer(boom, tend, .7)

# --- voice
voice = np.zeros(N)
for _, _, v in ORDER:
    if not v: continue
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(B / f'{v}.mp3'), '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    y = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768
    y = y / np.max(np.abs(y)) * .85
    i = int(voice_at[v] * SR); voice[i:i + len(y)] += y[:N - i]
# duck music under voice
env = np.abs(voice); k = int(.25 * SR); env = np.convolve(env, np.ones(k) / k, mode='same'); env = np.clip(env * 5, 0, 1)
duck = 1 - .5 * np.convolve(env, np.ones(int(.3 * SR)) / int(.3 * SR), mode='same')
music = np.stack([mixL, mixR]) * duck
m = np.max(np.abs(music)); music = music / m * .75
# gentle eq: remove rumble
music = np.stack([sosfilt(butter(2, 30, 'hp', fs=SR, output='sos'), c) for c in music])
mixed = music * .62 + np.stack([voice, voice]) * 1.0
mixed = np.tanh(mixed * 1.1) / np.tanh(1.1)
out = (np.clip(mixed, -1, 1) * 32767 * .93).astype(np.int16).T
with wave.open(str(B / 'mix.wav'), 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(out.tobytes())
print('total', round(TOTAL, 1), 's', {k: round(v, 1) for k, v in start.items()})
