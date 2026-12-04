/* Piezas comunes de las maquetas de "Tocar": canción inventada, reloj, Hop y diagramas de acordes.
   No es la app: es solo para ver y elegir diseño. */

const SONG = {
  title: 'Camino de tarde',
  artist: 'Canción de ejemplo',
  key: 'Do mayor',
  bpm: 84,
  difficulty: 2,
  bars: [
    { c: 'C', l: 'Sale el sol', sec: 'Estrofa' },
    { c: 'Am', l: 'detrás del cerro' },
    { c: 'F', l: 'y el camino' },
    { c: 'G', l: 'se despierta' },
    { c: 'C', l: 'Llevo la guitarra' },
    { c: 'Am', l: 'bajo el brazo' },
    { c: 'F', l: 'y en la boca' },
    { c: 'G', l: 'una canción' },
    { c: 'F', l: 'Vamos, vamos', sec: 'Estribillo' },
    { c: 'C', l: 'paso a paso' },
    { c: 'G', l: 'que la tarde' },
    { c: 'C', l: 'es para tocar' },
  ],
};

/* cuerdas de grave (6ª) a aguda (1ª); -1 = no se toca */
const SHAPES = {
  C: { f: [-1, 3, 2, 0, 1, 0], d: [0, 3, 2, 0, 1, 0] },
  Am: { f: [-1, 0, 2, 2, 1, 0], d: [0, 0, 2, 3, 1, 0] },
  F: { f: [1, 3, 3, 2, 1, 1], d: [1, 3, 4, 2, 1, 1] },
  G: { f: [3, 2, 0, 0, 0, 3], d: [2, 1, 0, 0, 0, 3] },
};

const JUDGES = ['good', 'good', 'good', 'warn', 'good', 'good', 'bad', 'good', 'good', 'warn', 'good', 'good'];
const judgeOf = (bar) => JUDGES[Math.abs(Math.floor(bar) || 0) % JUDGES.length];

const Clock = (() => {
  let pos = 0, playing = true, speed = 1, last = performance.now(), countin = false;
  const subs = [];
  const total = () => SONG.bars.length * 4;
  function frame(now) {
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    if (playing) {
      pos += dt * (SONG.bpm / 60) * speed;
      if (pos >= total()) pos = 0;
    }
    const p = Math.max(0, pos);
    const bar = Math.floor(p / 4);
    const inBar = p - bar * 4;
    const s = { pos, bar, beat: Math.floor(inBar), frac: inBar % 1, barFrac: inBar / 4, playing, speed, total: total(), pre: pos < 0 ? Math.ceil(-pos) : 0 };
    subs.forEach((f) => f(s));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {
    on: (f) => subs.push(f),
    toggle: () => { playing = !playing; return playing; },
    isPlaying: () => playing,
    restart: () => { pos = countin ? -4 : 0; },
    seekBar: (b) => { pos = b * 4; },
    setSpeed: (v) => { speed = v; },
    setCountIn: (v) => { countin = v; },
    speed: () => speed,
    get pos() { return pos; },
  };
})();;

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const songSeconds = () => (SONG.bars.length * 4) / (SONG.bpm / 60);

/* Hop, la mascota (misma geometría que app/src/ui/brand.ts) */
function hop(mood = 'idle', size = 80) {
  const N = '#1E2A4A', T = '#FF7A2F', I = '#FFB38A';
  const tilt = mood === 'joy' ? 22 : 12;
  const ear = (x, r, inner) =>
    `<rect x="${x}" y="2" width="10" height="27" rx="5" fill="${N}" transform="rotate(${r} ${x + 5} 27)"/>` +
    (inner ? `<rect x="${x + 2.5}" y="7" width="5" height="17" rx="2.5" fill="${I}" transform="rotate(${r} ${x + 5} 27)"/>` : '');
  const faces = {
    idle: `<circle cx="24.5" cy="37" r="3" fill="${N}"/><circle cx="39.5" cy="37" r="3" fill="${N}"/><circle cx="25.4" cy="36" r="1" fill="#fff"/><circle cx="40.4" cy="36" r="1" fill="#fff"/><path d="M29 45 Q32 48 35 45" fill="none" stroke="${N}" stroke-width="2" stroke-linecap="round"/><ellipse cx="32" cy="42.5" rx="2.6" ry="1.8" fill="${T}"/>`,
    joy: `<path d="M21 38 Q24.5 33.5 28 38" fill="none" stroke="${N}" stroke-width="2.4" stroke-linecap="round"/><path d="M36 38 Q39.5 33.5 43 38" fill="none" stroke="${N}" stroke-width="2.4" stroke-linecap="round"/><path d="M27 45 Q32 52 37 45 Z" fill="${N}"/><circle cx="18" cy="44" r="3" fill="${I}" opacity=".7"/><circle cx="46" cy="44" r="3" fill="${I}" opacity=".7"/>`,
    hmm: `<circle cx="26" cy="35.5" r="3" fill="${N}"/><circle cx="41" cy="35.5" r="3" fill="${N}"/><line x1="21" y1="30" x2="28" y2="29" stroke="${N}" stroke-width="1.8" stroke-linecap="round"/><path d="M29 47 L36 46" fill="none" stroke="${N}" stroke-width="2" stroke-linecap="round"/><ellipse cx="32" cy="42.5" rx="2.6" ry="1.8" fill="${T}"/>`,
  };
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${ear(18.5, -tilt, true)}${ear(35.5, tilt, true)}<path d="M32 22 C46 22 55 29 55 38 C55 49 43 58 32 62 C21 58 9 49 9 38 C9 29 18 22 32 22 Z" fill="#FFF7EC" stroke="#E3D2BC" stroke-width="1.6"/><g stroke="#E3D2BC" stroke-width="1"><line x1="12" y1="33" x2="52" y2="33"/><line x1="10.5" y1="39" x2="53.5" y2="39"/><line x1="12" y1="45" x2="52" y2="45"/></g>${faces[mood] || faces.idle}</svg>`;
}

/* Diagrama vertical de acorde */
function diagram(chord, o = {}) {
  const { fg = '#1E2A4A', dot = '#FF7A2F', txt = '#fff', size = 100, nums = true } = o;
  const sh = SHAPES[chord];
  if (!sh) return '';
  const xs = (i) => 14 + i * 14.4, ys = (j) => 24 + j * 17;
  let s = `<svg viewBox="0 0 100 118" width="${size}" height="${size * 1.18}" aria-hidden="true">`;
  s += `<line x1="${xs(0)}" y1="24" x2="${xs(5)}" y2="24" stroke="${fg}" stroke-width="4" stroke-linecap="round"/>`;
  for (let j = 1; j <= 5; j++) s += `<line x1="${xs(0)}" y1="${ys(j)}" x2="${xs(5)}" y2="${ys(j)}" stroke="${fg}" stroke-opacity=".35" stroke-width="1.2"/>`;
  for (let i = 0; i < 6; i++) s += `<line x1="${xs(i)}" y1="24" x2="${xs(i)}" y2="${ys(5)}" stroke="${fg}" stroke-opacity=".55" stroke-width="1.2"/>`;
  sh.f.forEach((f, i) => {
    if (f < 0) s += `<text x="${xs(i)}" y="15" text-anchor="middle" font-size="11" font-weight="700" fill="${fg}">×</text>`;
    else if (f === 0) s += `<circle cx="${xs(i)}" cy="11" r="3.4" fill="none" stroke="${fg}" stroke-width="1.4"/>`;
    else {
      s += `<circle cx="${xs(i)}" cy="${ys(f) - 8.5}" r="6.4" fill="${dot}"/>`;
      if (nums && sh.d[i]) s += `<text x="${xs(i)}" y="${ys(f) - 5}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${txt}">${sh.d[i]}</text>`;
    }
  });
  return s + '</svg>';
}

/* Pastilla para volver al índice de propuestas */
document.addEventListener('DOMContentLoaded', () => {
  const a = document.createElement('a');
  a.href = 'index.html';
  a.textContent = '◂ Todas las propuestas';
  a.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99;font:700 12px Inter,system-ui,sans-serif;color:#1E2A4A;background:#FFD166;padding:7px 12px;border-radius:999px;text-decoration:none;box-shadow:0 2px 0 rgba(0,0,0,.25)';
  document.body.appendChild(a);
});
