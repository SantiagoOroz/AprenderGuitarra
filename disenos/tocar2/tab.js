/* Datos de tablatura real + feedback simulado para las maquetas de la ronda 2.
   Cuerdas: 1 = aguda (línea de arriba en la tab) ... 6 = grave (línea de abajo). Necesita comun.js. */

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
const PLAN = ['A', 'D', 'A', 'E', 'A', 'D', 'A', 'E'];
const STRUM_SLOTS = [[0, 'D'], [2, 'D'], [3, 'U'], [5, 'U'], [6, 'D'], [7, 'U']]; // en corcheas

/* EV: cada golpe de la canción. t en pulsos (4 por compás). */
const EV = [];
PLAN.forEach((c, bar) => {
  SONG.bars.push({ c, l: '', sec: bar === 0 ? 'Intro' : bar === 4 ? 'Melodía' : undefined });
  if (bar < 4) {
    STRUM_SLOTS.forEach(([slot, dir]) => EV.push({ bar, t: bar * 4 + slot / 2, notes: CH[c], strum: dir, chord: c }));
  } else {
    ARP[c].forEach((n, slot) => EV.push({ bar, t: bar * 4 + slot / 2, notes: [n], strum: null, chord: c }));
  }
});
EV.forEach((e, i) => (e.i = i));

/* resultado simulado de cada golpe */
function resultOf(i) {
  if ((i * 7 + 3) % 17 === 0) return { r: 'wrong', ms: 0 };
  const k = (i * 5 + 2) % 11;
  if (k === 0) return { r: 'early', ms: -(62 + (i % 25)) };
  if (k === 1) return { r: 'late', ms: 70 + (i % 30) };
  return { r: 'good', ms: ((i * 13) % 31) - 15 };
}
EV.forEach((e) => Object.assign(e, resultOf(e.i)));

/* Feedback: avisa cuando el cursor deja atrás un golpe (con una pequeña ventana) */
const Fb = (() => {
  const subs = [];
  let next = 0, lastPos = 0;
  Clock.on((s) => {
    if (s.pos < lastPos - 1) next = 0; // vuelta al principio
    lastPos = s.pos;
    while (next < EV.length && s.pos >= EV[next].t + 0.08) {
      const ev = EV[next++];
      subs.forEach((f) => f(ev));
    }
    if (next > 0 && s.pos < EV[next - 1].t) next = EV.findIndex((e) => e.t + 0.08 > s.pos);
  });
  return {
    on: (f) => subs.push(f),
    passed: (i, pos) => pos >= EV[i].t + 0.08,
    reset: () => { next = 0; },
  };
})();

/* acorde que suena en una posición (pulsos) */
const barAt = (pos) => Math.floor(pos / 4) % SONG.bars.length;
const evAfter = (pos) => EV.find((e) => e.t >= pos - 0.001) || EV[0];
const fmtMs = (ms) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(ms) + ' ms';
const ARROW = { D: '↓', U: '↑' };

/* Regla de ritmo: marca de color donde caíste respecto al tiempo perfecto.
   Ligera: una barra, un tick, y una flecha ◂ pronto / tarde ▸. Devuelve update(ev). */
function timingRule(root, { range = 120, good = 40 } = {}) {
  root.classList.add('rule');
  root.innerHTML = `<i class="zone" style="width:${(good * 2) / (range * 2) * 100}%"></i><i class="mid"></i><b class="tick"></b><span class="l">◂ pronto</span><span class="r">tarde ▸</span>`;
  const tick = root.querySelector('.tick');
  return (ev) => {
    const ms = Math.max(-range, Math.min(range, ev.ms));
    tick.style.left = 50 + (ms / range) * 50 + '%';
    tick.className = 'tick ' + ev.r;
    tick.style.opacity = ev.r === 'wrong' ? 0 : 1;
    tick.getAnimations().forEach((a) => a.cancel());
    if (ev.r !== 'wrong') tick.animate([{ transform: 'translateX(-50%) scale(1.6)', opacity: 1 }, { transform: 'translateX(-50%) scale(1)', opacity: 1, offset: .2 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
  };
}
const RULE_CSS = `
.rule{position:relative;height:16px;border-radius:9px;background:rgba(127,127,127,.2)}
.rule .zone{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);background:rgba(60,203,143,.45);border-radius:8px}
.rule .mid{position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;background:currentColor;opacity:.7}
.rule .tick{position:absolute;top:-5px;width:8px;height:26px;border-radius:4px;transform:translateX(-50%);opacity:0}
.rule .tick.good{background:#3CCB8F}.rule .tick.early,.rule .tick.late{background:#FFB020}
.rule .l,.rule .r{position:absolute;top:22px;font:700 11px Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;opacity:.65}
.rule .l{left:0}.rule .r{right:0}
`;
document.head.insertAdjacentHTML('beforeend', `<style>${RULE_CSS}</style>`);
