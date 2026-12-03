"""Plays two looped wait-mode attempts so Hoy and Progreso have data. Not recorded."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
HERE = Path(__file__).parent
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(sys.argv[1], channel='chrome', headless=True,
        args=['--autoplay-policy=no-user-gesture-required'], viewport={'width': 1280, 'height': 720})
    ctx.add_init_script(path=str(HERE / 'fake_guitar.js'))
    page = ctx.new_page()
    page.goto(sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:5174/')
    page.wait_for_timeout(1500)
    for attempt in range(2):
        page.get_by_role('button', name='Canciones', exact=True).click()
        page.locator('.song-row').filter(has_text='Verano del 92').first.get_by_role('button', name='Practicar').click()
        page.wait_for_timeout(3000)
        page.get_by_label('Bucle').check()
        page.wait_for_timeout(300)
        hasta = page.locator('#view-practica input[type=number]').nth(1)
        hasta.fill('4')
        hasta.dispatch_event('change')
        page.wait_for_timeout(300)
        page.get_by_role('button', name='▶ Empezar').click()
        page.wait_for_timeout(2500)
        for i in range(40):
            if not page.evaluate("[...document.querySelectorAll('#view-practica *')].some(n => n.childElementCount===0 && n.offsetParent && /^(Toca|Sonó)/.test(n.textContent))"):
                break
            off = 2 if (attempt == 0 and i in (3, 7)) or (attempt == 1 and i == 5) else 0
            page.evaluate(f'window.__playWanted({off})')
            page.wait_for_timeout(1500)
        print('attempt', attempt, 'strums', i)
        page.screenshot(path=str(HERE / f'shot_after{attempt}.png'))
    for v in ['Hoy', 'Progreso', 'Calentamiento', 'Entrenadores']:
        page.get_by_role('button', name=v, exact=True).click()
        page.wait_for_timeout(1500)
        page.screenshot(path=str(HERE / f'shot_{v}.png'))
    ctx.close()
