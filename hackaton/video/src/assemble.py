"""Builds clips for every scene, cross-fades them and muxes the mix. Needs an ffmpeg with libx264 (WinGet Gyan build)."""
import glob, json, os, shutil, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

H = Path(__file__).parent; B = H / 'build'; OUT = H.parent / 'TabbitHop-SlayHacks.mp4'
FF = os.environ.get('FFMPEG') or next(iter(glob.glob(os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'WinGet', 'Packages', 'Gyan.FFmpeg*', '*', 'bin', 'ffmpeg.exe'))), None) or shutil.which('ffmpeg')
TL = json.load(open(B / 'timeline_final.json')); ORDER = TL['order']; START = TL['start']; XF = 0.4
APP = {'meet', 'songs', 'wait', 'progress'}
atl = json.load(open(B / 'app_timeline.json'))
CL = B / 'clips'; CL.mkdir(exist_ok=True)

def run(*a):
    r = subprocess.run([str(x) for x in a], capture_output=True, text=True)
    if r.returncode: print(r.stderr[-2500:]); sys.exit(1)

# ---- window frame for app scenes
WX, WY, WW, WH, R = 128, 122, 1664, 936, 28
bg = Image.new('RGB', (1920, 1080), (9, 14, 34))
glow = Image.new('RGB', (1920, 1080), (9, 14, 34)); d = ImageDraw.Draw(glow)
d.ellipse((-300, -300, 900, 700), fill=(70, 48, 190)); d.ellipse((1250, 600, 2300, 1500), fill=(190, 85, 30)); d.ellipse((1100, -400, 1900, 300), fill=(20, 120, 110))
bg = glow.filter(ImageFilter.GaussianBlur(200)); bg = Image.blend(Image.new('RGB', bg.size, (7, 11, 26)), bg, .65)
sh = Image.new('L', (1920, 1080), 0); ImageDraw.Draw(sh).rounded_rectangle((WX, WY + 22, WX + WW, WY + WH + 22), R, fill=190)
bg.paste(Image.new('RGB', bg.size, (0, 0, 0)), mask=sh.filter(ImageFilter.GaussianBlur(26)))
bg.save(B / 'appbg.png')
S = 4; mask = Image.new('L', (1920 * S // 2, 1080 * S // 2), 255)  # supersampled hole
frame = bg.convert('RGBA')
hole = Image.new('L', (1920 * 2, 1080 * 2), 255); ImageDraw.Draw(hole).rounded_rectangle((WX * 2, WY * 2, (WX + WW) * 2, (WY + WH) * 2), R * 2, fill=0)
hole = hole.resize((1920, 1080), Image.LANCZOS); frame.putalpha(hole)
ring = Image.new('RGBA', (1920 * 2, 1080 * 2), (0, 0, 0, 0)); ImageDraw.Draw(ring).rounded_rectangle((WX * 2 - 3, WY * 2 - 3, (WX + WW) * 2 + 3, (WY + WH) * 2 + 3), R * 2 + 3, outline=(255, 122, 47, 235), width=6)
ring = ring.resize((1920, 1080), Image.LANCZOS)
frame = Image.alpha_composite(frame, ring); frame.save(B / 'appframe.png')

# ---- clips
for name, dur, _ in ORDER:
    out = CL / f'{name}.mp4'
    if name not in APP:
        run(FF, '-y', '-v', 'error', '-framerate', 30, '-i', B / 'mg' / name / '%05d.jpg', '-frames:v', int(round(dur * 30)), '-c:v', 'libx264', '-crf', 14, '-preset', 'veryfast', '-pix_fmt', 'yuv420p', out)
    else:
        fr = [f for f in atl['frames'] if f['scene'] == name]; t0 = atl['tl'][name]['start']; t1 = atl['tl'][name]['end']
        lines = []
        for i, f in enumerate(fr):
            a = max(f['t'], t0); b = fr[i + 1]['t'] if i + 1 < len(fr) else t1
            if b <= a: continue
            lines.append(f"file 'app/{f['file']}'\nduration {b - a:.4f}")
        lines.append(f"file 'app/{fr[-1]['file']}'")
        (B / f'list_{name}.txt').write_text('\n'.join(lines), encoding='utf-8')
        run(FF, '-y', '-v', 'error', '-f', 'concat', '-safe', 0, '-i', B / f'list_{name}.txt', '-loop', 1, '-i', B / 'appbg.png', '-i', B / 'appframe.png', '-i', B / 'badge.png',
            '-filter_complex', f'[0:v]fps=30,scale={WW}:{WH}:flags=lanczos,format=rgb24[a];[1:v][a]overlay={WX}:{WY}[b];[b][2:v]overlay=0:0[c];[c][3:v]overlay=1400:12,format=yuv420p[v]',
            '-map', '[v]', '-t', dur, '-r', 30, '-c:v', 'libx264', '-crf', 14, '-preset', 'veryfast', out)
    print('clip', name)

# ---- final
ins = []; fc = []
for name, dur, _ in ORDER: ins += ['-i', CL / f'{name}.mp4']
ins += ['-i', B / 'mix.wav']
prev = '[0:v]'
for i in range(1, len(ORDER)):
    off = START[ORDER[i][0]]
    fc.append(f'{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={off:.3f}[x{i}]'); prev = f'[x{i}]'
tot = TL['total']
fc.append(f'{prev}fade=t=in:st=0:d=0.6,fade=t=out:st={tot - 1.4:.2f}:d=1.4,format=yuv420p[v]')
fc.append(f'[{len(ORDER)}:a]loudnorm=I=-15:TP=-1.5:LRA=9,afade=t=out:st={tot - 1.6:.2f}:d=1.6[a]')
run(FF, '-y', '-v', 'error', *ins, '-filter_complex', ';'.join(fc), '-map', '[v]', '-map', '[a]', '-t', f'{tot:.2f}', '-c:v', 'libx264', '-preset', 'medium', '-crf', 17, '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', OUT)
print(OUT, round(tot, 1), 's', round(OUT.stat().st_size / 1e6, 1), 'MB')
