"""Narration: one MP3 per segment of guion.json (needs `pip install edge-tts`)."""
import json, subprocess
from pathlib import Path
HERE = Path(__file__).parent
(HERE / 'build').mkdir(exist_ok=True)
for s in json.loads((HERE / 'guion.json').read_text(encoding='utf-8')):
    subprocess.run(['edge-tts', '--voice', 'es-AR-TomasNeural', '--rate=+4%', '--text', s['text'],
                    '--write-media', str(HERE / 'build' / f"{s['id']}.mp3")], check=True)
