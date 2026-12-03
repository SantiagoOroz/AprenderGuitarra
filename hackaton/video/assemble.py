"""Builds the final MP4 from build/frames (screencast timestamps) and the narration MP3s."""
import json, shutil, subprocess
from pathlib import Path
HERE = Path(__file__).parent
# Needs an ffmpeg with libx264 (Anaconda's lacks it): FFMPEG env var, or the WinGet Gyan build, or PATH.
import os, glob
FFMPEG = os.environ.get('FFMPEG') or next(iter(glob.glob(os.path.join(
    os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'WinGet', 'Packages', 'Gyan.FFmpeg*', '*', 'bin', 'ffmpeg.exe'))), None) or shutil.which('ffmpeg')
BUILD = HERE / 'build'
frames = json.loads((BUILD / 'frames.json').read_text(encoding='utf-8'))
timeline = json.loads((BUILD / 'timeline.json').read_text(encoding='utf-8'))
t0 = timeline[0]['start']
last = timeline[-1]
dur_last = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0',
                                 str(BUILD / f"{last['id']}.mp3")], capture_output=True, text=True).stdout)
t_end = last['voice'] + dur_last + 3.8

# Frames shown from t0: the one on screen at t0, then every later one, each until the next.
keep = [f for f in frames if f['t'] <= t0][-1:] + [f for f in frames if t0 < f['t'] < t_end]
lines = []
for i, f in enumerate(keep):
    start = max(f['t'], t0)
    nxt = keep[i + 1]['t'] if i + 1 < len(keep) else t_end
    lines.append(f"file 'frames/{f['file']}'\nduration {max(0.001, nxt - start):.4f}")
lines.append(f"file 'frames/{keep[-1]['file']}'")
(BUILD / 'frames.txt').write_text('\n'.join(lines), encoding='utf-8')

inputs, filters = [], []
for k, seg in enumerate(timeline):
    inputs += ['-i', str(BUILD / f"{seg['id']}.mp3")]
    ms = int((seg['voice'] - t0) * 1000)
    filters.append(f'[{k + 1}:a]adelay={ms}|{ms}[a{k}]')
mix = ''.join(f'[a{k}]' for k in range(len(timeline)))
filters.append(f'{mix}amix=inputs={len(timeline)}:normalize=0,apad[aout]')
out = HERE / 'TabbitHop-SlayHacks.mp4'
subprocess.run([FFMPEG, '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', str(BUILD / 'frames.txt'), *inputs,
                '-filter_complex', ';'.join(filters) + ';[0:v]fps=30,scale=1920:1080:flags=lanczos,format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st=' + f'{t_end - t0 - 0.8:.2f}' + ':d=0.8[vout]',
                '-map', '[vout]', '-map', '[aout]', '-t', f'{t_end - t0:.2f}',
                '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', str(out)],
               check=True)
print(out, round(t_end - t0, 1), 's')
