import sys, json
from playwright.sync_api import sync_playwright
JS = r"""
async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('aprender-guitarra'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const get = (store) => new Promise(res => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); });
  const atts = await get('attempts');
  const tpl = atts.filter(a => a.mode === 'wait').pop() || atts[0];
  const out = { n: atts.length, tpl: JSON.stringify(tpl).slice(0, 600) };
  const tx = db.transaction('attempts', 'readwrite'); const st = tx.objectStore('attempts');
  st.clear();
  const day = 86400000, now = Date.now();
  const scores = [54, 61, 66, 73, 79, 84, 90, 95];
  const hot = {2: .75, 3: .6, 6: .5, 7: .55, 10: .35, 11: .3};
  scores.forEach((sc, i) => {
    const a = JSON.parse(JSON.stringify(tpl)); delete a.id;
    a.date = now - (7 - i) * day * .9 - 3600000 * (i % 3);
    const k = 1 - i / 9;
    a.bars = Array.from({length: 15}, (_, b) => { const bar = b; const ev = 4; const base = (hot[bar] || .06) * k; return { bar, events: ev, misses: Math.round(ev * base * 1.1), offBeat: Math.round(ev * base * .5) }; });
    a.fromBar = 0; a.toBar = 14; a.score.notesPct = sc + 3; a.score.cleanPct = sc - 4; a.score.misses = Math.round((100 - sc) * .7); a.score.hits = 58; a.speed = i < 4 ? .75 : 1;
    for (const key of Object.keys(a.score)) if (typeof a.score[key] === 'number' && /total|overall|score/i.test(key)) a.score[key] = sc;
    st.add(a);
  });
  await new Promise(r => tx.oncomplete = r);
  out.after = (await get('attempts')).length; out.scoreKeys = Object.keys(tpl.score);
  return out;
}
"""
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(sys.argv[1], channel='chrome', headless=True, viewport={'width':1280,'height':720})
    page = ctx.new_page(); page.goto(sys.argv[2] if len(sys.argv)>2 else 'http://localhost:5174/'); page.wait_for_timeout(1500)
    print(json.dumps(page.evaluate(JS), indent=1)[:1500])
    page.get_by_role('button', name='Progreso', exact=True).first.click(); page.wait_for_timeout(1500)
    page.evaluate("document.scrollingElement.scrollTop=420"); page.wait_for_timeout(500)
    page.screenshot(path='build/seed_prog2.png')
    ctx.close()
