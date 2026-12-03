// Demo only: replaces the microphone with a synthesized guitar (Karplus-Strong plucked strings).
// window.__playWanted() reads the "Toca: ..." prompt of Práctica and strums exactly those notes.
(() => {
  let ctx = null;
  let dest = null;
  function ensure() {
    if (!ctx) {
      ctx = new AudioContext();
      dest = ctx.createMediaStreamDestination();
    }
    return ctx;
  }
  navigator.mediaDevices.getUserMedia = async () => {
    await ensure().resume();
    return dest.stream;
  };
  navigator.mediaDevices.enumerateDevices = async () => [
    { deviceId: 'default', kind: 'audioinput', label: 'Guitarra (demo)', groupId: 'g', toJSON() { return this; } },
  ];
  const OPEN = { 1: 64, 2: 59, 3: 55, 4: 50, 5: 45, 6: 40 };
  function pluck(midi, when, dur, gain) {
    const c = ensure();
    const sr = c.sampleRate;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const len = Math.floor(sr * dur);
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    // Additive pluck: fundamental plus weak overtones, fast attack, exponential decay.
    for (let k = 0; k < len; k++) {
      const t = k / sr;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 3) * Math.min(1, (dur - t) / 0.12);
      d[k] = env * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t) + 0.08 * Math.sin(6 * Math.PI * f * t));
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(g).connect(dest);
    src.start(when);
  }
  window.__strum = (midis, gap = 0, dur = 0.55) => {
    const c = ensure();
    const t0 = c.currentTime + 0.02;
    midis.forEach((m, k) => pluck(m, t0 + k * gap, dur, 0.5 / Math.sqrt(midis.length)));
  };
  /** Notes asked by the latest "Toca: ..." prompt (MIDI), kept even after "Sonó: ..." replaces it. */
  function parsePrompt(text) {
    const pos = [...text.matchAll(/cuerda (\d), traste (\d+)/g)];
    const all = pos.map((p) => OPEN[p[1]] + Number(p[2])).sort((a, b) => a - b);
    // One note per pitch class keeps the chroma balanced, like a light strum.
    const seen = new Set();
    return all.filter((m) => (seen.has(m % 12) ? false : (seen.add(m % 12), true)));
  }
  window.__last = null;
  new MutationObserver((muts) => {
    for (const m of muts) {
      const n = m.target.nodeType === 3 ? m.target.parentElement : m.target;
      const t = n?.textContent ?? '';
      if (n?.closest?.('#view-practica') && /^Toca: /.test(t) && t.length < 300) window.__last = parsePrompt(t);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });
  window.__wanted = () => window.__last;
  window.__playWanted = (offset = 0) => {
    const w = window.__wanted();
    if (!w || !w.length) return null;
    window.__strum(w.map((m) => (m < 52 ? m + 12 : m) + offset));
    return w;
  };
})();
