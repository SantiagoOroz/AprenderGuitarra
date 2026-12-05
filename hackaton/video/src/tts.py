import json, subprocess, sys
from pathlib import Path
H = Path(__file__).parent
voice = sys.argv[1] if len(sys.argv) > 1 else 'en-US-AndrewNeural'
for s in json.loads((H/'script.json').read_text(encoding='utf-8')):
    subprocess.run(['edge-tts','--voice',voice,'--rate=-3%','--text',s['text'],'--write-subtitles',str(H/'build'/f"{s['id']}.vtt"),'--write-media',str(H/'build'/f"{s['id']}.mp3")],check=True)
    d=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(H/'build'/f"{s['id']}.mp3")],capture_output=True,text=True).stdout.strip()
    print(s['id'],d)
