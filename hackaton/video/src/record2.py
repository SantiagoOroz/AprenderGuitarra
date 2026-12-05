"""Records the app in use (English captions, fake cursor). usage: record2.py <profile> <url>. Writes build/app/<scene>/frames + app_timeline.json"""
import base64, json, shutil, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright
H=Path(__file__).parent; VID=H.parent; B=H/'build'/'app'
PROFILE,URL=sys.argv[1],sys.argv[2]
DUR={'meet':15.2,'songs':16.8,'wait':15.5,'progress':9.6}
only=sys.argv[3].split(',') if len(sys.argv)>3 else list(DUR)
TLF=H/'build'/'app_timeline.json'
prev=json.load(open(TLF)) if (len(sys.argv)>3 and TLF.exists()) else {'frames':[],'tl':{}}
if len(sys.argv)<=3: shutil.rmtree(B,ignore_errors=True)
B.mkdir(parents=True,exist_ok=True)
for sc in only: shutil.rmtree(B/sc,ignore_errors=True)
frames=[]; tl=dict(prev['tl'])
with sync_playwright() as p:
    ctx=p.chromium.launch_persistent_context(PROFILE,channel='chrome',headless=True,args=['--autoplay-policy=no-user-gesture-required'],viewport={'width':1280,'height':720},device_scale_factor=1.5)
    ctx.add_init_script(path=str(VID/'fake_guitar.js')); ctx.add_init_script(path=str(H/'overlay2.js'))
    page=ctx.new_page(); page.goto(URL); page.wait_for_timeout(1800); page.evaluate('__d.boot()')
    cdp=ctx.new_cdp_session(page)
    cur={'dir':None}
    def on_frame(ev):
        d=cur['dir']
        if d is not None:
            n=len(frames); (d/f'{n:05d}.jpg').write_bytes(base64.b64decode(ev['data'])); frames.append((d.name,n,ev['metadata']['timestamp']))
        cdp.send('Page.screencastFrameAck',{'sessionId':ev['sessionId']})
    cdp.on('Page.screencastFrame',on_frame)
    cdp.send('Page.startScreencast',{'format':'jpeg','quality':90,'maxWidth':1920,'maxHeight':1080})
    def wait_until(t):
        while time.time()<t: page.wait_for_timeout(int(min(100,max(1,(t-time.time())*1000))))
    def mv(loc,click=True,pause=250):
        bb=loc.bounding_box(); x=bb['x']+bb['width']/2; y=bb['y']+bb['height']/2
        page.evaluate(f'__d.cur({x-6},{y-4})'); page.wait_for_timeout(800)
        if click: page.evaluate(f'__d.ripple({x},{y})'); page.wait_for_timeout(120); loc.click()
        page.wait_for_timeout(pause)
    def cap(t): page.evaluate(f'__d.caption({json.dumps(t)})')
    def nav(name): mv(page.get_by_role('button',name=name,exact=True).first); page.evaluate('document.scrollingElement.scrollTop=0')
    def strum(wrong=False): page.evaluate(f'window.__playWanted({2 if wrong else 0})')
    for sid in DUR:
        if sid not in only: continue
        d=B/sid; d.mkdir()
        if sid not in ('wait','meet'): cur['dir']=d; t0=time.time(); end=t0+DUR[sid]
        if sid=='meet':
            page.goto(URL); page.wait_for_timeout(2000); page.evaluate('__d.boot()'); page.wait_for_timeout(500)
            cur['dir']=d; t0=time.time(); end=t0+DUR[sid]
            cap('Your daily route, planned by Hop'); page.wait_for_timeout(2200)
            mv(page.locator('.route').first if page.locator('.route').count() else page.get_by_text('Tu ruta de hoy').first,click=False)
            page.wait_for_timeout(1800); cap('Warm up  →  change chords  →  review  →  play')
            page.evaluate('__d.scrollTo(380,1800)'); page.wait_for_timeout(3600)
            cap('Your own songs, always one tap away'); page.evaluate('__d.scrollTo(0,1600)')
        elif sid=='songs':
            cap(''); nav('Canciones'); cap('Every song scored 1–10 from its chords'); page.wait_for_timeout(1800)
            y=page.evaluate("(()=>{const h=[...document.querySelectorAll('#view-biblioteca h2, #view-biblioteca h3, #view-biblioteca summary')].find(n=>/incluidas/i.test(n.textContent));return h?h.getBoundingClientRect().top+scrollY-110:900})()")
            page.evaluate(f'__d.scrollTo({y},2200)'); page.wait_for_timeout(3600)
            page.evaluate(f'__d.scrollTo({y}+330,2200)'); page.wait_for_timeout(2800)
            page.evaluate('__d.scrollTo(0,1000)'); page.wait_for_timeout(1100)
            cap('One tap → an easier version of any song')
            mv(page.locator('.song-row').filter(has_text='Fuego').first.get_by_role('button',name='Practicar')); page.wait_for_timeout(1600)
            page.evaluate("__d.glow('.pr-cifra-version',true)")
        elif sid=='wait':
            page.goto(URL); page.wait_for_timeout(1200); page.evaluate('__d.boot()')
            nav('Canciones'); mv(page.locator('.song-row').filter(has_text='Verano del 92').first.get_by_role('button',name='Practicar')); page.wait_for_timeout(1300)
            sel=page.locator('#view-practica select').first; mv(sel,click=False,pause=200); sel.select_option(index=1); page.wait_for_timeout(600)
            page.evaluate('__d.cur(640,300)'); page.wait_for_timeout(900)
            cur['dir']=d; t0=time.time(); end=t0+DUR[sid]
            cap('Wait Mode: shows the chord, then listens'); page.wait_for_timeout(900)
            play=page.locator('#view-practica button').filter(has_text='▶').first
            bb=play.bounding_box(); page.evaluate(f"__d.cur({bb['x']+20},{bb['y']+20})")
            wait_until(t0+2.6); page.evaluate(f"__d.ripple({bb['x']+bb['width']/2},{bb['y']+bb['height']/2})"); play.click()
            plan=[(5.6,False),(7.4,False),(9.4,True),(12.0,False),(13.8,False)]
            for at,wrong in plan:
                wait_until(t0+at)
                if wrong: cap('Wrong chord? It tells you what it heard')
                if at==12.0: cap('Play it right → it moves on')
                strum(wrong)
        elif sid=='progress':
            page.goto(URL); page.wait_for_timeout(1200); page.evaluate('__d.boot()')
            nav('Progreso'); cap('Every attempt, scored over time'); page.wait_for_timeout(2600)
            y=page.evaluate("(()=>{const n=[...document.querySelectorAll('#view-progreso *')].find(n=>n.childElementCount===0&&/Mapa de calor/.test(n.textContent));return n?n.getBoundingClientRect().top+scrollY-300:500})()")
            cap('A heat map of the bars where you stumble'); page.evaluate(f'__d.scrollTo({y},2200)')
        wait_until(end); tl[sid]={'start':t0,'end':end}; cur['dir']=None
    cdp.send('Page.stopScreencast'); ctx.close()
keep=[f for f in prev['frames'] if f['scene'] not in only]
json.dump({'frames':keep+[{'scene':s,'file':f'{s}/{n:05d}.jpg','t':t} for s,n,t in frames],'tl':tl},open(H/'build'/'app_timeline.json','w'))
print(len(frames),'frames')
