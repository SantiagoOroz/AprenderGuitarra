/* Ronda 3: motor común (datos de tab con dedos, feedback simulado, metrónomo, opciones, cinta y piezas).
   Necesita comun.js antes. Cuerdas: 1 = aguda (línea de arriba) ... 6 = grave. */

SONG.title = 'Pasos de tarde';
SONG.artist = 'Tab de ejemplo · La mayor';
SONG.bpm = 70;
SONG.bars.length = 0;

const CH = {
  A: [[5, 0], [4, 2], [3, 2], [2, 2], [1, 0]],
  D: [[4, 0], [3, 2], [2, 3], [1, 2]],
  E: [[6, 0], [5, 2], [4, 2], [3, 1], [2, 0], [1, 0]],
};
const ARP = {
  A: [[5, 0], [4, 2], [3, 2], [2, 2], [1, 0], [2, 2], [3, 2], [4, 2]],
  D: [[4, 0], [3, 2], [2, 3], [1, 2], [2, 3], [3, 2], [4, 0], [3, 2]],
  E: [[6, 0], [5, 2], [4, 2], [3, 1], [2, 0], [3, 1], [4, 2], [5, 2]],
};
const FG = { A: { 4: 1, 3: 2, 2: 3 }, D: { 3: 1, 1: 2, 2: 3 }, E: { 5: 2, 4: 3, 3: 1 } }; // dedo por cuerda
const PLAN = ['A', 'D', 'A', 'E', 'A', 'D', 'A', 'E'];
const STRUM_SLOTS = [[0, 'D'], [2, 'D'], [3, 'U'], [5, 'U'], [6, 'D'], [7, 'U']]; // en corcheas
const ARROW = { D: '↓', U: '↑' };
const FCOL = { 1: '#2F80ED', 2: '#8B5CF6', 3: '#EC4899', 4: '#0E7490' };

const EV = [];
const withF = (c, ns) => ns.map(([s, f]) => [s, f, f > 0 ? FG[c][s] || 0 : 0]);
PLAN.forEach((c, bar) => {
  SONG.bars.push({ c, l: '', sec: bar === 0 ? 'Rasgueo' : bar === 4 ? 'Notas sueltas' : undefined });
  if (bar < 4) STRUM_SLOTS.forEach(([slot, dir]) => EV.push({ bar, t: bar * 4 + slot / 2, notes: withF(c, CH[c]), strum: dir, chord: c }));
  else ARP[c].forEach((n, slot) => EV.push({ bar, t: bar * 4 + slot / 2, notes: withF(c, [n]), strum: null, chord: c }));
});
EV.forEach((e, i) => (e.i = i));

function resultOf(i) {
  if ((i * 7 + 3) % 17 === 0) return { r: 'wrong', ms: 0 };
  const k = (i * 5 + 2) % 11;
  if (k === 0) return { r: 'early', ms: -(62 + (i % 25)) };
  if (k === 1) return { r: 'late', ms: 70 + (i % 30) };
  return { r: 'good', ms: ((i * 13) % 31) - 15 };
}
EV.forEach((e) => Object.assign(e, resultOf(e.i)));

const Fb = (() => {
  const subs = [];
  let next = 0, lastPos = 0;
  Clock.on((s) => {
    if (s.pos < lastPos - 1) next = 0;
    lastPos = s.pos;
    while (next < EV.length && s.pos >= EV[next].t + 0.08) subs.forEach((f) => f(EV[next++]));
    if (next > 0 && s.pos < EV[next - 1].t) next = Math.max(0, EV.findIndex((e) => e.t + 0.08 > s.pos));
  });
  return { on: (f) => subs.push(f) };
})();

/* ------------------------------------------------------------ opciones */
const Opts = { chords: true, fingers: true, met: true, sub: false, countin: true, vol: 0.6 };
const optSubs = [];
function applyOpts() {
  const b = document.body;
  b.classList.toggle('no-chords', !Opts.chords);
  b.classList.toggle('no-fingers', !Opts.fingers);
  b.classList.toggle('met-on', Opts.met);
  Clock.setCountIn(Opts.countin);
  optSubs.forEach((f) => f(Opts));
}
function optionsBar(el, { fingers = true } = {}) {
  el.classList.add('opts');
  el.innerHTML = `<button class="tg" data-k="chords">Acordes</button>${fingers ? '<button class="tg" data-k="fingers">Dedos</button>' : ''}<button class="tg" data-k="met">♩ Metrónomo</button>
  <span class="metpanel"><input type="range" min="0" max="1" step=".05" value="${Opts.vol}" aria-label="Volumen"><label><input type="checkbox" data-k="sub"> Corcheas</label><label><input type="checkbox" data-k="countin" checked> Cuenta de entrada</label></span>`;
  const sync = () => el.querySelectorAll('.tg').forEach((b) => b.classList.toggle('on', Opts[b.dataset.k]));
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.tg');
    if (b) { Opts[b.dataset.k] = !Opts[b.dataset.k]; Met.unlock(); sync(); applyOpts(); }
    const c = e.target.closest('input[type=checkbox]');
    if (c) { Opts[c.dataset.k] = c.checked; applyOpts(); }
  });
  el.querySelector('input[type=range]').oninput = (e) => { Opts.vol = +e.target.value; Met.unlock(); };
  sync();
}

/* ------------------------------------------------------------ metrónomo */
const Met = (() => {
  let ctx = null, lastIdx = null;
  const unlock = () => { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (ctx && ctx.state === 'suspended') ctx.resume(); };
  document.addEventListener('pointerdown', unlock, { once: false });
  function click(kind) {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = kind === 'acc' ? 1500 : kind === 'sub' ? 700 : 1000;
    const v = Opts.vol * (kind === 'sub' ? 0.45 : 1) * 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.09);
  }
  Clock.on((s) => {
    const idx = Math.floor(s.pos * 2);
    if (lastIdx === null) lastIdx = idx;
    if (idx !== lastIdx) {
      lastIdx = idx;
      if (s.playing) {
        const counting = s.pos < 0;
        if (idx % 2 === 0) { if (Opts.met || (counting && Opts.countin)) click(((idx / 2) % 4 + 4) % 4 === 0 ? 'acc' : 'beat'); }
        else if (Opts.met && Opts.sub) click('sub');
      }
    }
  });
  return { unlock };
})();

/* ------------------------------------------------------------ regla de ritmo */
function timingRule(root, { range = 120, good = 40 } = {}) {
  root.classList.add('rule');
  root.innerHTML = `<i class="zone" style="width:${(good * 2) / (range * 2) * 100}%"></i><i class="mid"></i><b class="tick"></b><span class="l">◂ pronto</span><span class="r">tarde ▸</span>`;
  const tick = root.querySelector('.tick');
  return (ev) => {
    const ms = Math.max(-range, Math.min(range, ev.ms));
    tick.style.left = 50 + (ms / range) * 50 + '%';
    tick.className = 'tick ' + ev.r;
    tick.getAnimations().forEach((a) => a.cancel());
    if (ev.r !== 'wrong') tick.animate([{ transform: 'translateX(-50%) scale(1.6)', opacity: 1 }, { transform: 'translateX(-50%) scale(1)', opacity: 1, offset: .2 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
  };
}

/* ------------------------------------------------------------ piezas */
/* rasgueo fijo: 8 casillas (corcheas) con la cuenta 1 y 2 y 3 y 4 y */
function patternRow(el) {
  el.classList.add('pat');
  el.innerHTML = Array.from({ length: 8 }, (_, i) => `<div class="sl"><b></b><i>${i % 2 ? 'y' : i / 2 + 1}</i></div>`).join('');
  const cells = [...el.children];
  let lb = -1, lastSlot = -1;
  Clock.on((s) => {
    if (s.bar !== lb) {
      lb = s.bar;
      const strum = s.bar < 4;
      el.classList.toggle('loose', !strum);
      cells.forEach((c, i) => { const d = STRUM_SLOTS.find(([sl]) => sl === i); c.firstChild.textContent = strum ? (d ? ARROW[d[1]] : '·') : '·'; c.classList.toggle('rest', strum && !d); c.className = 'sl' + (strum && !d ? ' rest' : ''); });
    }
    const slot = s.pos < 0 ? -1 : Math.floor(s.barFrac * 8);
    if (slot !== lastSlot) { lastSlot = slot; cells.forEach((c, i) => c.classList.toggle('now', i === slot)); }
  });
  Fb.on((ev) => {
    if (!ev.strum) return;
    const c = cells[Math.round((ev.t - ev.bar * 4) * 2)];
    if (!c) return;
    c.classList.remove('good', 'early', 'late', 'wrong'); void c.offsetWidth; c.classList.add(ev.r);
    setTimeout(() => c.classList.remove(ev.r), 650);
  });
}
function beatDots(el) {
  el.classList.add('bdots');
  el.innerHTML = '<i class="a"></i><i></i><i></i><i></i>';
  const d = [...el.children];
  Clock.on((s) => { const b = s.pos < 0 ? ((Math.floor(s.pos) % 4) + 4) % 4 : s.beat; d.forEach((x, i) => x.classList.toggle('on', i === b && s.playing)); });
}
function pendulum(el, size = 70) {
  el.innerHTML = `<svg viewBox="0 0 60 80" width="${size}" height="${size * 80 / 60}"><path d="M8 76 L24 6 H36 L52 76 Z" fill="currentColor" opacity=".16" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><g id="pnd" style="transform-origin:30px 70px"><line x1="30" y1="70" x2="30" y2="10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><rect x="24" y="24" width="12" height="12" rx="3" fill="#FF7A2F" stroke="currentColor" stroke-width="2" id="wt"/></g></svg>`;
  const p = el.querySelector('#pnd');
  Clock.on((s) => { p.style.transform = `rotate(${Math.sin(Math.PI * s.pos) * 30}deg)`; });
}
function countIn(el) {
  el.classList.add('cnt');
  let last = 0;
  Clock.on((s) => { const n = s.pre > 0 ? 5 - s.pre : 0; if (n !== last) { last = n; el.textContent = n || ''; el.classList.toggle('show', !!n); if (n) el.animate([{ transform: 'scale(1.5)', opacity: 1 }, { transform: 'scale(1)', opacity: .9 }], { duration: 300 }); } });
}
function legend(el) {
  el.classList.add('leg');
  el.innerHTML = [1, 2, 3, 4].map((n) => `<span><i style="background:${FCOL[n]}"></i>${['índice', 'medio', 'anular', 'meñique'][n - 1]}</span>`).join('');
}

/* ------------------------------------------------------------ cinta */
/* o: { PPB, Y0, RG, bw, labelY, arrowY, finger:'edge'|'inline'|'badge'|'none', arrows:true, headX() } */
function ribbon(svg, o) {
  const Y = (s) => o.Y0 + (s - 1) * o.RG;
  const total = SONG.bars.length * 4;
  const hx = () => (o.headX ? o.headX() : svg.clientWidth * 0.22);
  let g = '<rect class="zone" id="rz" rx="14"/><g id="rw">';
  for (let s = 1; s <= 6; s++) g += `<line class="sline" x1="-400" x2="${total * o.PPB + 4000}" y1="${Y(s)}" y2="${Y(s)}"/>`;
  for (let b = 0; b <= total; b++) g += `<line class="bg${b % 4 === 0 ? ' acc' : ''}" x1="${b * o.PPB}" x2="${b * o.PPB}" y1="${Y(1) - o.RG * .5}" y2="${Y(6) + o.RG * .5}"/>${b < total ? `<text class="bn${b % 4 === 0 ? ' acc' : ''}" x="${b * o.PPB + 6}" y="${Y(6) + o.RG * 1.15}">${(b % 4) + 1}</text>` : ''}`;
  SONG.bars.forEach((b, i) => { const x = i * o.PPB * 4; g += `<line class="barl" x1="${x}" x2="${x}" y1="${Y(1) - o.RG * .5}" y2="${Y(6) + o.RG * .5}"/><text class="chl" id="chl${i}" x="${x + 12}" y="${o.labelY}">${b.c}</text>`; });
  g += `<line class="barl" x1="${total * o.PPB}" x2="${total * o.PPB}" y1="${Y(1) - o.RG * .5}" y2="${Y(6) + o.RG * .5}"/>`;
  EV.forEach((e) => {
    const cx = e.t * o.PPB + o.PPB * .25, ss = e.notes.map((n) => n[0]), top = Math.min(...ss), bot = Math.max(...ss);
    const y0 = Y(top) - o.RG * .46, h = (bot - top) * o.RG + o.RG * .92, my = (Y(top) + Y(bot)) / 2, half = o.bw / 2;
    g += `<g class="ev" id="ev${e.i}"><rect class="blk" x="${cx - half}" y="${y0}" width="${o.bw}" height="${h}" rx="${Math.min(18, o.RG * .44)}"/>`;
    e.notes.forEach(([s, f, fg]) => {
      g += `<text class="fr" x="${cx}" y="${Y(s)}" style="font-size:${o.RG * .62}px">${f}</text>`;
      if (fg && o.finger === 'edge') g += `<rect class="fing" x="${cx - half + 6}" y="${Y(s) - o.RG * .27}" width="6" height="${o.RG * .54}" rx="3" fill="${FCOL[fg]}"/>`;
      if (fg && o.finger === 'inline') g += `<text class="fing fi" x="${cx + half - 9}" y="${Y(s) + o.RG * .22}" style="font-size:${Math.max(10, o.RG * .3)}px">${fg}</text>`;
      if (fg && o.finger === 'badge') g += `<g class="fing"><circle cx="${cx + half + 15}" cy="${Y(s)}" r="${Math.max(9, o.RG * .26)}" class="bd"/><text class="bdt" x="${cx + half + 15}" y="${Y(s)}" style="font-size:${Math.max(11, o.RG * .3)}px">${fg}</text></g>`;
    });
    const off = o.finger === 'badge' ? 42 : 20;
    g += `<text class="mk" id="ml${e.i}" x="${cx - half - 20}" y="${my}">◂</text><text class="mk" id="mr${e.i}" x="${cx + half + off}" y="${my}">▸</text>`;
    if (e.strum && o.arrows) g += `<text class="st" id="st${e.i}" x="${cx}" y="${o.arrowY}">${ARROW[e.strum]}</text>`;
    g += '</g>';
  });
  g += '</g><line class="head" id="rh" y1="' + (Y(1) - o.RG * 1.3) + '" y2="' + (Y(6) + o.RG * .9) + '"/>';
  svg.innerHTML = g;
  const world = svg.querySelector('#rw'), zone = svg.querySelector('#rz'), head = svg.querySelector('#rh');
  const state = EV.map(() => '');
  const els = EV.map((e) => svg.querySelector('#ev' + e.i));
  const sts = EV.map((e) => svg.querySelector('#st' + e.i));
  function layout() {
    const x = hx();
    zone.setAttribute('x', x - o.bw / 2 - 12); zone.setAttribute('width', o.bw + 24);
    zone.setAttribute('y', Y(1) - o.RG * .95); zone.setAttribute('height', 5 * o.RG + o.RG * 1.9);
    head.setAttribute('x1', x); head.setAttribute('x2', x);
  }
  layout(); addEventListener('resize', layout);
  Fb.on((ev) => {
    els[ev.i].animate([{ transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'ease-out' });
    if (ev.r === 'wrong') els[ev.i].animate([{ transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(0)' }], { duration: 260 });
  });
  let lb = -1;
  Clock.on((s) => {
    world.setAttribute('transform', `translate(${hx() - s.pos * o.PPB},0)`);
    EV.forEach((e, i) => {
      const done = s.pos >= e.t + 0.08, want = 'ev' + (done ? ' ' + e.r : '');
      if (state[i] !== want) { state[i] = want; els[i].setAttribute('class', want); }
      if (sts[i]) sts[i].setAttribute('class', 'st' + (Math.abs(s.pos - e.t) < .14 ? ' on' : ''));
    });
    if (s.bar !== lb) { lb = s.bar; SONG.bars.forEach((_, i) => svg.querySelector('#chl' + i).setAttribute('class', 'chl' + (i === (s.bar + 1) % SONG.bars.length ? ' next' : ''))); }
  });
  return { layout };
}

/* ------------------------------------------------------------ estilos comunes */
document.head.insertAdjacentHTML('beforeend', `<style>
.rule{position:relative;height:16px;border-radius:9px;background:rgba(127,127,127,.22)}
.rule .zone{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);background:rgba(60,203,143,.5);border-radius:8px}
.rule .mid{position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;background:currentColor;opacity:.7}
.rule .tick{position:absolute;top:-5px;width:8px;height:26px;border-radius:4px;transform:translateX(-50%);opacity:0}
.rule .tick.good{background:#3CCB8F}.rule .tick.early,.rule .tick.late{background:#FFB020}
.rule .l,.rule .r{position:absolute;top:22px;font:700 11px Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;opacity:.7}.rule .l{left:0}.rule .r{right:0}
/* cinta */
.ev{transform-box:fill-box;transform-origin:center}
.ev .blk{fill:var(--blk,#fff);stroke:var(--blks,#1E2A4A);stroke-width:2.5;transition:fill .06s}
.ev .fr{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;text-anchor:middle;dominant-baseline:central;fill:var(--fr,#1E2A4A)}
.ev.good .blk{fill:#3CCB8F;stroke:#16805a}.ev.early .blk,.ev.late .blk{fill:#FFB020;stroke:#a86a00}.ev.wrong .blk{fill:#E5483E;stroke:#8e2a22}
.ev.good .fr,.ev.wrong .fr{fill:#fff}
.ev .mk{display:none;font:800 26px Inter;text-anchor:middle;dominant-baseline:central;fill:#FFB020;stroke:var(--mkstroke,#1E2A4A);stroke-width:1.2px;paint-order:stroke}
.ev.early text.mk[id^=ml]{display:block}.ev.late text.mk[id^=mr]{display:block}
.ev .fi{font-family:Inter;font-weight:700;text-anchor:middle;fill:var(--fr,#1E2A4A);opacity:.55}
.ev.good .fi,.ev.wrong .fi{fill:#fff;opacity:.8}
.ev .bd{fill:var(--bdf,rgba(30,42,74,.08));stroke:var(--bds,#5C6683);stroke-width:1.6}.ev .bdt{font-family:Inter;font-weight:800;text-anchor:middle;dominant-baseline:central;fill:var(--bds,#5C6683)}
.ev .st{font:800 26px 'Bricolage Grotesque';text-anchor:middle;fill:var(--stc,#5C6683)}.st.on{fill:#FF7A2F}
.sline{stroke:var(--sl,#2a3350);stroke-opacity:.55;stroke-width:1.6}
.barl{stroke:var(--bar,#2a3350);stroke-width:2.6}
.chl{font:800 34px 'Bricolage Grotesque';fill:var(--chl,#1E2A4A);letter-spacing:-.04em}.chl.next{opacity:.45}
.zone{fill:rgba(255,122,47,.13)}.head{stroke:#FF7A2F;stroke-width:4;stroke-linecap:round}
.bg,.bn{display:none}.met-on .bg{display:block;stroke:var(--sl,#2a3350);stroke-opacity:.22;stroke-width:1.5;stroke-dasharray:3 7}.met-on .bg.acc{stroke-opacity:.5;stroke-dasharray:none;stroke-width:2}
.met-on .bn{display:block;font:700 17px Inter;fill:var(--sl,#2a3350);opacity:.55}.met-on .bn.acc{opacity:.95;font-weight:800;fill:#C24A0C}
.no-chords .chl{display:none}.no-fingers .fing{display:none}
/* opciones */
.opts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.tg{border:2px solid var(--tgb,#F0E2CE);background:var(--tgbg,#fff);color:var(--tgc,#5C6683);padding:7px 13px;border-radius:999px;font:700 13px Inter,sans-serif;cursor:pointer}
.tg.on{background:var(--tgon,#1E2A4A);border-color:var(--tgon,#1E2A4A);color:var(--tgonc,#fff)}
.metpanel{display:none;align-items:center;gap:12px;font:600 12.5px Inter;color:var(--tgc,#5C6683)}.met-on .metpanel{display:inline-flex}
.metpanel label{display:flex;gap:5px;align-items:center;cursor:pointer}.metpanel input[type=range]{width:90px}
/* rasgueo fijo */
.pat{display:grid;grid-template-columns:repeat(8,1fr);gap:7px}
.pat .sl{height:64px;border-radius:15px;background:var(--pbg,rgba(30,42,74,.06));border:2px solid var(--pbd,#F0E2CE);display:grid;grid-template-rows:1fr auto;place-items:center;padding:6px 0 4px;transition:.07s;position:relative}
.pat .sl b{font:800 30px/1 'Bricolage Grotesque';color:var(--pc,#5C6683)}.pat .sl i{font:700 11px Inter;font-style:normal;color:var(--pc,#5C6683);opacity:.7}
.pat .sl.rest{opacity:.4}.pat.loose{opacity:.35}
.pat .sl.now{background:#FF7A2F;border-color:#FF7A2F;transform:translateY(-4px) scale(1.05);box-shadow:0 0 22px rgba(255,122,47,.5)}.pat .sl.now b,.pat .sl.now i{color:#1E2A4A;opacity:1}
.pat .sl.good{background:#3CCB8F;border-color:#3CCB8F}.pat .sl.early,.pat .sl.late{background:#FFB020;border-color:#FFB020}.pat .sl.wrong{background:#E5483E;border-color:#E5483E}
.pat .sl.good b,.pat .sl.wrong b{color:#fff}
/* metrónomo */
.bdots{display:none;gap:10px;align-items:center}.met-on .bdots{display:flex}
.bdots i{width:16px;height:16px;border-radius:50%;background:var(--bdot,rgba(30,42,74,.18));transition:.08s}.bdots i.on{background:#FFB020;transform:scale(1.3);box-shadow:0 0 14px #FFB020}.bdots i.a.on{background:#FF7A2F;box-shadow:0 0 16px #FF7A2F}
.cnt{position:fixed;left:50%;top:44%;transform:translate(-50%,-50%);font:800 clamp(140px,26vh,260px)/1 'Bricolage Grotesque';color:#FF7A2F;-webkit-text-stroke:6px #1E2A4A;paint-order:stroke fill;pointer-events:none;opacity:0;z-index:50}.cnt.show{opacity:.92}
.leg{display:flex;gap:14px;font:600 12px Inter;color:var(--tgc,#5C6683)}.leg span{display:flex;align-items:center;gap:6px}.leg i{width:6px;height:16px;border-radius:3px}
</style>`);
