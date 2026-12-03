// Title cards and captions drawn over the app for the hackathon video.
(() => {
  const css = `
  #demo-card{position:fixed;inset:0;z-index:99999;background:#FFF7EC;display:flex;align-items:center;justify-content:center;
    font-family:'Bricolage Grotesque Variable',system-ui,sans-serif;color:#1E2A4A;opacity:0;transition:opacity .5s ease;pointer-events:none}
  #demo-card.on{opacity:1}
  #demo-card .inner{max-width:980px;padding:40px;display:flex;gap:48px;align-items:center}
  #demo-card h1{font-size:84px;line-height:1;margin:0 0 18px;letter-spacing:-2px}
  #demo-card h1 b{color:#FF7A2F}
  #demo-card p{font-family:'Inter Variable',system-ui,sans-serif;font-size:30px;margin:0 0 12px;color:#3a4566}
  #demo-card .tag{display:inline-block;margin-top:18px;padding:8px 16px;border-radius:999px;background:#1E2A4A;color:#FFF7EC;
    font:600 20px 'Inter Variable',system-ui,sans-serif;letter-spacing:1px}
  #demo-card .big{font-size:60px;line-height:1.05;margin:0 0 26px}
  #demo-card ul{list-style:none;padding:0;margin:0}
  #demo-card li{font:500 32px 'Inter Variable',system-ui,sans-serif;margin:14px 0;padding-left:52px;position:relative}
  #demo-card li:before{content:'?';position:absolute;left:0;top:-2px;width:38px;height:38px;border-radius:50%;background:#FF7A2F;color:#fff;
    display:flex;align-items:center;justify-content:center;font:700 24px 'Bricolage Grotesque Variable'}
  #demo-card .note{font-size:17px;color:#5C6683;margin-top:30px}
  #demo-card .hopbig svg{width:260px;height:auto}
  #demo-cap{pointer-events:none;position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);z-index:99998;background:#1E2A4A;color:#FFF7EC;
    padding:12px 26px;border-radius:999px;font:600 24px 'Bricolage Grotesque Variable',system-ui,sans-serif;opacity:0;
    transition:opacity .35s ease, transform .35s ease;box-shadow:0 8px 24px rgba(30,42,74,.25);white-space:nowrap;margin-left:124px}
  #demo-cap.on{opacity:1;transform:translate(-50%,0)}
  #demo-cap:before{content:'';display:inline-block;width:12px;height:12px;border-radius:50%;background:#FF7A2F;margin-right:12px;vertical-align:2px}
  #demo-chips{pointer-events:none;position:fixed;right:28px;top:110px;z-index:99998;display:flex;flex-direction:column;gap:10px;opacity:0;transition:opacity .4s}
  #demo-chips.on{opacity:1}
  #demo-chips div{background:#fff;border:2px solid #1E2A4A;border-radius:14px;padding:10px 16px;font:600 19px 'Inter Variable',system-ui,sans-serif;color:#1E2A4A;box-shadow:0 4px 0 #1E2A4A}
  #demo-chips div span{color:#FF7A2F;margin-right:8px}
  .demo-glow{outline:4px solid #FF7A2F !important;outline-offset:6px;border-radius:10px;transition:outline .3s}
  `;
  function boot() {
    if (document.getElementById('demo-style')) return;
    const st = document.createElement('style');
    st.id = 'demo-style';
    st.textContent = css;
    document.head.append(st);
    const card = document.createElement('div');
    card.id = 'demo-card';
    const cap = document.createElement('div');
    cap.id = 'demo-cap';
    const chips = document.createElement('div');
    chips.id = 'demo-chips';
    document.body.append(card, cap, chips);
  }
  const hop = () => document.querySelector('#hop-dock-mascot')?.innerHTML ?? '';
  const logo = () => document.querySelector('#brand-logo')?.innerHTML ?? '';
  window.__demo = {
    card(kind) {
      boot();
      const c = document.getElementById('demo-card');
      if (!kind) { c.classList.remove('on'); return; }
      if (kind === 'titulo') {
        c.innerHTML = `<div class="inner"><div class="hopbig">${logo().replace(/width="\d+"/, 'width="220"').replace(/height="\d+"/, 'height="220"')}</div>
          <div><h1>Tabbit<b>Hop</b></h1><p style="max-width:560px">Aprendé guitarra con tus propias canciones, saltito a saltito.</p><span class="tag">SLAY HACKS 2026</span></div></div>`;
      } else if (kind === 'problema') {
        c.innerHTML = `<div class="inner"><div><p class="big"><b style="color:#1E2A4A">Practicar solo es<br>practicar <span style="color:#FF7A2F">a ciegas</span>.</b></p>
          <ul><li>¿En qué compás me trabo?</li><li>¿Qué nota sonó mal?</li><li>¿Estoy mejorando?</li></ul></div></div>`;
      } else if (kind === 'cierre') {
        c.innerHTML = `<div class="inner"><div class="hopbig">${logo().replace(/width="\d+"/, 'width="200"').replace(/height="\d+"/, 'height="200"')}</div>
          <div><h1>Tabbit<b>Hop</b></h1><p>Gratis · en el navegador · sin registro</p><p style="font-size:24px">Aprendé tus canciones, saltito a saltito.</p>
          <p class="note">En este video, la guitarra que escucha el modo Espera es un sonido sintetizado enviado como micrófono.<br>Con una guitarra real funciona igual, con tu micrófono.</p></div></div>`;
      }
      requestAnimationFrame(() => c.classList.add('on'));
    },
    caption(text) {
      boot();
      const el = document.getElementById('demo-cap');
      if (!text) { el.classList.remove('on'); return; }
      el.textContent = text;
      el.classList.add('on');
    },
    chips(items) {
      boot();
      const el = document.getElementById('demo-chips');
      if (!items) { el.classList.remove('on'); return; }
      el.innerHTML = items.map((t) => `<div><span>●</span>${t}</div>`).join('');
      el.classList.add('on');
    },
    glow(selector, on) {
      const n = document.querySelector(selector);
      if (n) n.classList.toggle('demo-glow', on);
    },
    scrollTo(y, ms = 1200) {
      const el = document.scrollingElement;
      const from = el.scrollTop;
      const t0 = performance.now();
      return new Promise((res) => {
        const step = (t) => {
          const k = Math.min(1, (t - t0) / ms);
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          el.scrollTop = from + (y - from) * e;
          if (k < 1) requestAnimationFrame(step); else res();
        };
        requestAnimationFrame(step);
      });
    },
  };
})();
