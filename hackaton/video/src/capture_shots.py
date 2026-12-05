"""Clean screenshots of the app for the README. usage: capture_shots.py <profile> <url>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
VID = Path(__file__).parent.parent; OUT = VID.parent.parent / 'docs' / 'img'
P, URL = sys.argv[1], sys.argv[2]
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(P, channel='chrome', headless=True, args=['--autoplay-policy=no-user-gesture-required'], viewport={'width': 1280, 'height': 720}, device_scale_factor=1.5)
    ctx.add_init_script(path=str(VID / 'fake_guitar.js'))
    page = ctx.new_page(); page.goto(URL); page.wait_for_timeout(2000)
    shot = lambda n: page.screenshot(path=str(OUT / f'{n}.png'))
    shot('hoy')
    page.get_by_role('button', name='Canciones', exact=True).first.click(); page.wait_for_timeout(800)
    page.evaluate("document.querySelector('#view-biblioteca').scrollIntoView()"); page.evaluate("(()=>{const h=[...document.querySelectorAll('#view-biblioteca h2,#view-biblioteca h3,#view-biblioteca summary')].find(n=>/incluidas/i.test(n.textContent)); if(h) scrollTo(0,h.getBoundingClientRect().top+scrollY-100)})()"); page.wait_for_timeout(600); shot('canciones')
    page.locator('.song-row').filter(has_text='Verano del 92').first.get_by_role('button', name='Practicar').click(); page.wait_for_timeout(2200)
    page.locator('#view-practica select').first.select_option(index=1); page.wait_for_timeout(500)
    page.locator('#view-practica button').filter(has_text='▶').first.click(); page.wait_for_timeout(2500)
    page.evaluate('window.__playWanted(0)'); page.wait_for_timeout(1400)
    page.evaluate('window.__playWanted(2)'); page.wait_for_timeout(1300); shot('espera')
    page.goto(URL); page.wait_for_timeout(1500)
    page.get_by_role('button', name='Progreso', exact=True).first.click(); page.wait_for_timeout(1200)
    page.evaluate("document.scrollingElement.scrollTop=420"); page.wait_for_timeout(500); shot('progreso')
    ctx.close()
