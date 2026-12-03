"""Records the hackathon demo: the real app driven by Playwright, captured with the CDP screencast.

Usage: python record.py <profile dir> <app url>
Writes build/frames/*.jpg, build/frames.json (timestamps) and build/timeline.json (segment starts).
"""
import json, shutil, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
BUILD = HERE / 'build'
FRAMES = BUILD / 'frames'
PROFILE, URL = sys.argv[1], sys.argv[2]

SEGS = json.loads((HERE / 'guion.json').read_text(encoding='utf-8'))
PAD = {'titulo': 1.8, 'problema': 1.3, 'hoy': 1.2, 'canciones': 1.6, 'facil': 1.4,
       'espera': 6.0, 'tecnica': 3.0, 'entrenadores': 1.6, 'progreso': 1.8, 'cierre': 3.8}
LEAD = {'titulo': 0.9}  # seconds of silence before the voice starts in a segment


def audio_len(seg_id: str) -> float:
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0',
                          str(BUILD / f'{seg_id}.mp3')], capture_output=True, text=True).stdout
    return float(out)


shutil.rmtree(FRAMES, ignore_errors=True)
FRAMES.mkdir(parents=True)
frames: list[dict] = []
timeline: list[dict] = []

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        PROFILE, channel='chrome', headless=True, args=['--autoplay-policy=no-user-gesture-required'],
        viewport={'width': 1280, 'height': 720}, device_scale_factor=1.5)
    ctx.add_init_script(path=str(HERE / 'fake_guitar.js'))
    ctx.add_init_script(path=str(HERE / 'overlay.js'))
    page = ctx.new_page()
    page.goto(URL)
    page.wait_for_timeout(2000)
    page.evaluate("__demo.card('titulo')")
    page.wait_for_timeout(800)

    cdp = ctx.new_cdp_session(page)

    def on_frame(ev):
        n = len(frames)
        path = FRAMES / f'{n:05d}.jpg'
        import base64
        path.write_bytes(base64.b64decode(ev['data']))
        frames.append({'file': path.name, 't': ev['metadata']['timestamp']})
        cdp.send('Page.screencastFrameAck', {'sessionId': ev['sessionId']})

    cdp.on('Page.screencastFrame', on_frame)
    cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 90, 'maxWidth': 1920, 'maxHeight': 1080})
    page.wait_for_timeout(300)

    def wait_until(t_end: float) -> None:
        while time.time() < t_end:
            page.wait_for_timeout(min(100, max(1, int((t_end - time.time()) * 1000))))

    def nav(name: str) -> None:
        page.get_by_role('button', name=name, exact=True).click()
        page.evaluate('document.scrollingElement.scrollTop = 0')

    def open_song(title: str) -> None:
        nav('Canciones')
        page.locator('.song-row').filter(has_text=title).first.get_by_role('button', name='Practicar').click()
        page.wait_for_timeout(2200)

    def strum_loop(t_end: float, wrong_at: set[int], counter: list[int]) -> None:
        while time.time() < t_end - 0.6:
            k = counter[0]
            page.evaluate(f'window.__playWanted({2 if k in wrong_at else 0})')
            counter[0] += 1
            wait_until(min(t_end, time.time() + 1.9))

    strums = [0]
    for seg in SEGS:
        sid = seg['id']
        start = time.time()
        end = start + LEAD.get(sid, 0.5) + audio_len(sid) + PAD[sid]
        timeline.append({'id': sid, 'start': start, 'voice': start + LEAD.get(sid, 0.5)})
        if sid == 'titulo':
            pass
        elif sid == 'problema':
            page.evaluate("__demo.card(null)")
            page.wait_for_timeout(450)
            page.evaluate("__demo.card('problema')")
        elif sid == 'hoy':
            page.evaluate("__demo.card(null)")
            nav('Hoy')
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.wait_for_timeout(3500)
            page.evaluate('__demo.scrollTo(260, 1800)')
            page.wait_for_timeout(2600)
            page.evaluate('__demo.scrollTo(0, 1500)')
        elif sid == 'canciones':
            nav('Canciones')
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.wait_for_timeout(1800)
            y = page.evaluate("(() => { const h = [...document.querySelectorAll('#view-biblioteca h2, #view-biblioteca h3, #view-biblioteca summary')].find(n => /incluidas/i.test(n.textContent)); return h ? h.getBoundingClientRect().top + scrollY - 110 : 900; })()")
            page.evaluate(f'__demo.scrollTo({y}, 2600)')
            page.wait_for_timeout(4200)
            page.evaluate(f'__demo.scrollTo({y} + 380, 2600)')
            page.wait_for_timeout(3000)
            page.evaluate('__demo.scrollTo(0, 1600)')
        elif sid == 'facil':
            page.evaluate("__demo.caption(null)")
            open_song('Fuego')
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.wait_for_timeout(1200)
            page.evaluate("__demo.glow('.pr-cifra-version', true)")
            page.wait_for_timeout(3000)
            page.evaluate("__demo.glow('.pr-cifra-version', false)")
        elif sid == 'espera':
            page.evaluate("__demo.caption(null)")
            open_song('Verano del 92')
            page.get_by_role('button', name='▶ Empezar').click()
            page.wait_for_timeout(1200)
            y = page.evaluate("(() => { const r = [...document.querySelectorAll('#view-practica .coach-say')].find(n => n.offsetParent); return r ? r.getBoundingClientRect().top + scrollY - 260 : 500; })()")
            page.evaluate(f'__demo.scrollTo({y}, 1200)')
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.wait_for_timeout(1400)
            strum_loop(end, {3}, strums)
        elif sid == 'tecnica':
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.evaluate("__demo.chips(['Detección de tono', 'Acordes por cromagrama', 'Detección de ataques', 'Sin servidor: todo local'])")
            strum_loop(end, set(), strums)
        elif sid == 'entrenadores':
            page.evaluate("__demo.chips(null)")
            page.get_by_role('button', name='Detener').click()
            nav('Calentamiento')
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.wait_for_timeout(4200)
            nav('Entrenadores')
        elif sid == 'progreso':
            nav('Progreso')
            page.evaluate(f"__demo.caption({json.dumps(seg['caption'])})")
            page.wait_for_timeout(2500)
            y = page.evaluate("(() => { const n = [...document.querySelectorAll('#view-progreso *')].find(n => n.childElementCount === 0 && /Mapa de calor/.test(n.textContent)); return n ? n.getBoundingClientRect().top + scrollY - 330 : 400; })()")
            page.evaluate(f'__demo.scrollTo({y}, 2200)')
        elif sid == 'cierre':
            page.evaluate("__demo.caption(null)")
            page.evaluate("__demo.card('cierre')")
        wait_until(end)

    cdp.send('Page.stopScreencast')
    page.wait_for_timeout(300)
    ctx.close()

(BUILD / 'frames.json').write_text(json.dumps(frames), encoding='utf-8')
(BUILD / 'timeline.json').write_text(json.dumps(timeline), encoding='utf-8')
print('frames', len(frames), 'length', round(timeline[-1]['start'] - timeline[0]['start'], 1), '+ cierre')
