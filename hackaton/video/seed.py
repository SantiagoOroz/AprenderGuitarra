"""Prepares a demo profile (songs + one practice attempt) for the hackathon video. Not recorded."""
import sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5174/'
PROFILE = sys.argv[2]
HERE = Path(__file__).parent
ARGS = ['--autoplay-policy=no-user-gesture-required']

def add_builtin(page, title):
    row = page.locator('#view-biblioteca .builtin-diff').locator('xpath=../../..').filter(has_text=title).first
    btn = row.get_by_role('button', name='Agregar')
    if btn.count():
        btn.click()
        page.wait_for_timeout(700)

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(PROFILE, channel='chrome', headless=True, args=ARGS,
                                               viewport={'width': 1280, 'height': 720})
    ctx.add_init_script(path=str(HERE / 'fake_guitar.js'))
    page = ctx.new_page()
    page.goto(URL)
    page.wait_for_timeout(1500)
    page.get_by_role('button', name='Canciones', exact=True).click()
    for t in ['Verano del 92', 'Bad Moon Rising', 'Three Little Birds', '505', 'Fuego', 'Knockin']:
        add_builtin(page, t)
    page.screenshot(path=str(HERE / 'shot_canciones.png'))
    print('rows:', page.locator('.song-row').count())
    browser_done = True
    ctx.close()
