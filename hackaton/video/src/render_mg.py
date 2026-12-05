"""Render motion-graphics scenes from mg.html. usage: render_mg.py <scene> [--test t1,t2,...] [--part i/n]"""
import sys, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
H=Path(__file__).parent; OUT=H/'build'/'mg'
FPS=30
scene=sys.argv[1]
test=None; part=(0,1)
for a in sys.argv[2:]:
    if a.startswith('--test='): test=[float(x) for x in a[7:].split(',')]
    if a.startswith('--part='): i,n=a[7:].split('/'); part=(int(i),int(n))
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',headless=True)
    pg=b.new_page(viewport={'width':1920,'height':1080})
    pg.goto((H/'mg.html').as_uri()); pg.wait_for_timeout(800)
    pg.evaluate("document.fonts.ready")
    if test:
        for t in test:
            pg.evaluate(f"show('{scene}',{t})"); pg.wait_for_timeout(60)
            pg.screenshot(path=str(H/'build'/f'test_{scene}_{t}.png'))
    else:
        dur=pg.evaluate(f"show('{scene}',0)")
        if scene=='badge':
            pg.evaluate("show('badge',0)"); pg.screenshot(path=str(H/'build'/'badge.png'),omit_background=True,clip={'x':1400,'y':0,'width':520,'height':130}); sys.exit()
        d=OUT/scene; d.mkdir(parents=True,exist_ok=True)
        n=int(dur*FPS)
        for k in range(part[0],n,part[1]):
            pg.evaluate(f"show('{scene}',{k/FPS})")
            pg.screenshot(path=str(d/f'{k:05d}.jpg'),type='jpeg',quality=93)
        print(scene,n,'frames')
    b.close()
