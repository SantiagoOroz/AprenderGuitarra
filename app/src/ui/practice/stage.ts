/**
 * The play screen ("Cinta clara", disenos/tocar3/a-cinta-clara.html): chord now / next, the
 * strum pattern of the bar, the timing rule, the tab ribbon that scrolls under a fixed play
 * head, and the transport (restart, play, repeat, bar rail, speed).
 *
 * It only draws: practice.ts owns playback and calls `frame(tick)` on every animation frame
 * with the (smoothed) song position in alphaTab ticks.
 */
import { hopElement, type HopMood } from '../brand';
import { el } from '../shared';
import {
  barAt,
  chordIndexAt,
  chordNameAt,
  nextChordAfter,
  SLOT_TICKS,
  type RibbonModel,
} from '../../practice/ribbonModel';
import { TICKS_PER_QUARTER } from '../../practice/expected';

export interface StageOptions {
  /** Show chord names. */
  chords: boolean;
  /** Show the finger numbers. */
  fingers: boolean;
  /** Metronome: clicks and the beat grid. */
  met: boolean;
  /** Metronome on eighth notes too. */
  sub: boolean;
  /** One bar of clicks before playing. */
  countIn: boolean;
  /** Metronome volume 0..1. */
  vol: number;
}

export type ResultKind = 'good' | 'early' | 'late' | 'wrong';

export interface StageHandlers {
  back(): void;
  play(): void;
  restart(): void;
  repeat(): void;
  seekBar(bar: number): void;
  speed(value: number): void;
  options(o: StageOptions): void;
}

const OPTS_KEY = 'tabbithop.tocar.opciones';
const DEFAULT_OPTS: StageOptions = { chords: true, fingers: true, met: true, sub: false, countIn: true, vol: 0.6 };

export function loadStageOptions(): StageOptions {
  try {
    const raw = localStorage.getItem(OPTS_KEY);
    if (raw) return { ...DEFAULT_OPTS, ...(JSON.parse(raw) as Partial<StageOptions>) };
  } catch {
    // Default options.
  }
  return { ...DEFAULT_OPTS };
}

function saveStageOptions(o: StageOptions): void {
  try {
    localStorage.setItem(OPTS_KEY, JSON.stringify(o));
  } catch {
    // Not saved: still applies for this session.
  }
}

const SPEEDS = [0.5, 0.75, 1];
/** Timing rule: ±RULE_MS across, the green zone is ±GOOD_MS. */
const RULE_MS = 120;
const ARROW: Record<'D' | 'U', string> = { D: '↓', U: '↑' };
const SVG_NS = 'http://www.w3.org/2000/svg';

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);

function button(text: string, className: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', { text, className, attrs: { type: 'button', title, 'aria-label': title } });
  b.addEventListener('click', onClick);
  return b;
}

// ---------------------------------------------------------------------------------- ribbon

interface Geometry {
  k: number;
  rg: number;
  y0: number;
  labelY: number;
  arrowY: number;
  height: number;
  ppb: number;
  bw: number;
  headX: number;
}

class Ribbon {
  private model: RibbonModel | null = null;
  private geo: Geometry | null = null;
  private world: SVGGElement | null = null;
  private evEls: SVGGElement[] = [];
  private stEls: (SVGTextElement | null)[] = [];
  private chordEls: (SVGTextElement | null)[] = [];
  private evState: string[] = [];
  private lit = new Set<number>();
  private nextChord = -1;
  private current: number | null = null;

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly box: HTMLElement,
  ) {}

  /** Index into `model.events` by event index (the ExpectedEvent index). */
  private byIndex = new Map<number, number>();

  setModel(model: RibbonModel | null): void {
    this.model = model;
    this.build();
  }

  /** Rebuilds the drawing for the current size (keeps results). */
  build(): void {
    const m = this.model;
    const prevState = this.evState;
    this.svg.replaceChildren();
    this.world = null;
    this.evEls = [];
    this.stEls = [];
    this.chordEls = [];
    this.lit.clear();
    this.nextChord = -1;
    this.byIndex.clear();
    if (!m || m.bars.length === 0) {
      this.evState = [];
      return;
    }
    const w = Math.max(200, this.box.clientWidth);
    const h = Math.max(120, this.box.clientHeight);
    const n = m.strings;
    const baseH = 100 + (n - 1) * 40 + 70;
    const k = Math.max(0.42, Math.min(1.3, h / baseH, w / 880));
    // Dense parts (sixteenths) get more room per beat and narrower blocks.
    const ticks = [...new Set(m.events.map((e) => e.tick))].sort((a, b) => a - b);
    let minGap = SLOT_TICKS;
    for (let i = 1; i < ticks.length; i++) {
      const g = ticks[i] - ticks[i - 1];
      if (g >= TICKS_PER_QUARTER / 8 && g < minGap) minGap = g;
    }
    const ppb = 165 * k * Math.min(1.6, SLOT_TICKS / minGap);
    const g: Geometry = {
      k,
      rg: 40 * k,
      y0: 100 * k,
      labelY: 46 * k,
      arrowY: 78 * k,
      height: baseH * k,
      ppb,
      bw: Math.max(18, Math.min(60 * k, 0.8 * ppb * (minGap / TICKS_PER_QUARTER))),
      headX: Math.max(54 * k, w * 0.22),
    };
    this.geo = g;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${g.height}`);
    this.svg.setAttribute('width', String(w));
    this.svg.setAttribute('height', String(g.height));

    const Y = (s: number): number => g.y0 + (s - 1) * g.rg;
    const X = (tick: number): number => (tick / TICKS_PER_QUARTER) * g.ppb;
    const top = Y(1) - g.rg * 0.5;
    const bot = Y(n) + g.rg * 0.5;
    const endX = X(m.totalTicks);
    // The play head goes under the blocks so it never hides the fret numbers.
    let s = `<rect class="zone" x="${g.headX - g.bw / 2 - 12 * k}" y="${Y(1) - g.rg * 0.95}" width="${g.bw + 24 * k}" height="${(n - 1) * g.rg + g.rg * 1.9}" rx="${14 * k}"/><line class="head" x1="${g.headX}" x2="${g.headX}" y1="${Y(1) - g.rg * 1.3}" y2="${Y(n) + g.rg * 0.85}"/><g class="world">`;
    for (let i = 1; i <= n; i++) s += `<line class="sline" x1="${-w}" x2="${endX + w * 2}" y1="${Y(i)}" y2="${Y(i)}"/>`;
    const fs = (px: number): string => `font-size:${px.toFixed(1)}px`;
    for (const bar of m.bars) {
      for (let b = 0; b < bar.beats; b++) {
        const x = X(bar.startTick + b * bar.beatTicks);
        const acc = b === 0 ? ' acc' : '';
        if (b > 0) s += `<line class="bg${acc}" x1="${x}" x2="${x}" y1="${top}" y2="${bot}"/>`;
        s += `<text class="bn${acc}" x="${x + 6 * k}" y="${Y(n) + g.rg * 1.2}" style="${fs(17 * k)}">${b + 1}</text>`;
      }
      const x = X(bar.startTick);
      s += `<line class="barl" x1="${x}" x2="${x}" y1="${top}" y2="${bot}"/>`;
    }
    s += `<line class="barl" x1="${endX}" x2="${endX}" y1="${top}" y2="${bot}"/>`;
    m.chords.forEach((c, i) => {
      if (c.name !== null) s += `<text class="chl" data-c="${i}" x="${X(c.tick) + 10 * k}" y="${g.labelY}" style="${fs(34 * k)}">${esc(c.name)}</text>`;
    });
    const half = g.bw / 2;
    const fretSize = g.rg * 0.62;
    const badgeR = Math.max(8, g.rg * 0.27);
    const badgeDx = half + badgeR + 5 * k;
    m.events.forEach((e, i) => {
      this.byIndex.set(e.index, i);
      const cx = X(e.tick);
      const ss = e.notes.map((nt) => nt.string);
      const t = Math.min(...ss);
      const b = Math.max(...ss);
      const y0 = Y(t) - g.rg * 0.46;
      const hh = (b - t) * g.rg + g.rg * 0.92;
      const my = (Y(t) + Y(b)) / 2;
      s += `<g class="ev" data-i="${i}"><rect class="blk" x="${cx - half}" y="${y0}" width="${g.bw}" height="${hh}" rx="${Math.min(16 * k, g.rg * 0.44)}"/>`;
      for (const nt of e.notes) {
        s += `<text class="fr" x="${cx}" y="${Y(nt.string)}" style="${fs(fretSize)}">${nt.fret}</text>`;
        if (nt.finger > 0) {
          s += `<g class="fing"><circle class="bd" cx="${cx + badgeDx}" cy="${Y(nt.string)}" r="${badgeR}"/><text class="bdt" x="${cx + badgeDx}" y="${Y(nt.string)}" style="${fs(Math.max(10, g.rg * 0.3))}">${nt.finger}</text></g>`;
        }
      }
      const off = e.notes.some((nt) => nt.finger > 0) ? badgeDx + badgeR + 12 * k : half + 16 * k;
      s += `<text class="mk ml" x="${cx - half - 16 * k}" y="${my}" style="${fs(24 * k)}">◂</text><text class="mk mr" x="${cx + off}" y="${my}" style="${fs(24 * k)}">▸</text>`;
      if (e.strum) s += `<text class="st" x="${cx}" y="${g.arrowY}" style="${fs(26 * k)}">${ARROW[e.strum]}</text>`;
      s += '</g>';
    });
    s += '</g>';
    this.svg.innerHTML = s;

    this.world = this.svg.querySelector('g.world');
    this.evEls = Array.from(this.svg.querySelectorAll<SVGGElement>('g.ev'));
    this.stEls = this.evEls.map((g2) => g2.querySelector<SVGTextElement>('text.st'));
    this.chordEls = m.chords.map((_, i) => this.svg.querySelector<SVGTextElement>(`text.chl[data-c="${i}"]`));
    this.evState = m.events.map((_, i) => prevState[i] ?? '');
    this.evState.forEach((st, i) => {
      if (st) this.evEls[i].setAttribute('class', `ev ${st}`);
    });
    if (this.current !== null) this.setCurrent(this.current);
  }

  frame(tick: number): void {
    const m = this.model;
    const g = this.geo;
    if (!m || !g || !this.world) return;
    this.world.setAttribute('transform', `translate(${(g.headX - (tick / TICKS_PER_QUARTER) * g.ppb).toFixed(2)},0)`);

    // Strum arrows light up while their block is under the head.
    const near = TICKS_PER_QUARTER * 0.14;
    const now = new Set<number>();
    let lo = 0;
    let hi = m.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (m.events[mid].tick < tick - near) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < m.events.length && m.events[i].tick <= tick + near; i++) if (this.stEls[i]) now.add(i);
    for (const i of this.lit) if (!now.has(i)) this.stEls[i]?.setAttribute('class', 'st');
    for (const i of now) if (!this.lit.has(i)) this.stEls[i]?.setAttribute('class', 'st on');
    this.lit = now;

    // The next chord name is dimmed.
    const ci = chordIndexAt(m.chords, tick);
    let nx = -1;
    for (let i = ci + 1; i < m.chords.length; i++) {
      if (m.chords[i].name !== null) {
        nx = i;
        break;
      }
    }
    if (nx !== this.nextChord) {
      if (this.nextChord >= 0) this.chordEls[this.nextChord]?.setAttribute('class', 'chl');
      if (nx >= 0) this.chordEls[nx]?.setAttribute('class', 'chl next');
      this.nextChord = nx;
    }
  }

  result(eventIndex: number, kind: ResultKind): void {
    const i = this.byIndex.get(eventIndex);
    if (i === undefined) return;
    this.evState[i] = kind;
    const g = this.evEls[i];
    if (!g) return;
    g.setAttribute('class', `ev ${kind}${this.current === eventIndex ? ' cur' : ''}`);
    g.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    if (kind === 'wrong') {
      g.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 240 });
    }
  }

  clearResults(): void {
    this.evState = this.evState.map(() => '');
    for (const g of this.evEls) g.setAttribute('class', 'ev');
    if (this.current !== null) this.setCurrent(this.current);
  }

  /** Highlights the event the player has to play now (wait mode). */
  setCurrent(eventIndex: number | null): void {
    const prev = this.current === null ? undefined : this.byIndex.get(this.current);
    if (prev !== undefined) this.evEls[prev]?.classList.remove('cur');
    this.current = eventIndex;
    const i = eventIndex === null ? undefined : this.byIndex.get(eventIndex);
    if (i !== undefined) this.evEls[i]?.classList.add('cur');
  }
}

// ---------------------------------------------------------------------------------- stage

export class PlayStage {
  readonly root: HTMLElement;
  /** Header slot for the mode selector. */
  readonly modeSlot: HTMLElement;
  /** Messages (notices, errors, microphone hints, wait progress). */
  readonly statusSlot: HTMLElement;
  /** Shown instead of the ribbon when the song has no tab (audio player). */
  readonly altSlot: HTMLElement;

  private opts: StageOptions;
  private model: RibbonModel | null = null;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly chordEl: HTMLElement;
  private readonly nextEl: HTMLElement;
  private readonly pat: HTMLElement;
  private readonly dots: HTMLElement;
  private readonly tick: HTMLElement;
  private readonly say: HTMLElement;
  private readonly hop: { node: HTMLElement; set(m: HopMood): void };
  private readonly ribbon: Ribbon;
  private readonly ribBox: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly repeatBtn: HTMLButtonElement;
  private readonly speedSeg: HTMLElement;
  private readonly cnt: HTMLElement;
  private readonly optEls: { tg: HTMLButtonElement[]; vol: HTMLInputElement; sub: HTMLInputElement; countIn: HTMLInputElement };

  private lastBar = -1;
  private lastSlot = -2;
  private lastBeat = -2;
  private lastChord = '\u0000';
  private lastNext = '\u0000';
  private lastTick = 0;
  private slotEvents: (number | null)[] = [];
  private loop: { from: number; to: number } | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly h: StageHandlers) {
    this.opts = loadStageOptions();

    // header
    const back = button('◂ Volver', 'tc-back', 'Volver', () => h.back());
    this.titleEl = el('h1', { className: 'tc-title' });
    this.subEl = el('div', { className: 'tc-sub' });
    this.modeSlot = el('div', { className: 'tc-mode' });
    const tg = (key: 'chords' | 'fingers' | 'met', text: string, title: string): HTMLButtonElement => {
      const b = button(text, 'tc-tg', title, () => {
        this.opts[key] = !this.opts[key];
        this.applyOptions(true);
      });
      b.dataset.k = key;
      return b;
    };
    const vol = el('input', { attrs: { type: 'range', min: '0', max: '1', step: '0.05', 'aria-label': 'Volumen del metrónomo' } });
    vol.value = String(this.opts.vol);
    vol.addEventListener('input', () => {
      this.opts.vol = Number(vol.value);
      this.applyOptions(true);
    });
    const check = (text: string, key: 'sub' | 'countIn'): { label: HTMLLabelElement; input: HTMLInputElement } => {
      const input = el('input', { attrs: { type: 'checkbox' } });
      input.checked = this.opts[key];
      input.addEventListener('change', () => {
        this.opts[key] = input.checked;
        this.applyOptions(true);
      });
      return { label: el('label', {}, [input, ` ${text}`]), input };
    };
    const sub = check('Corcheas', 'sub');
    const countIn = check('Cuenta de entrada', 'countIn');
    const tgs = [
      tg('chords', 'Acordes', 'Mostrar el nombre de los acordes'),
      tg('fingers', 'Dedos', 'Mostrar qué dedo pisa cada nota'),
      tg('met', '♩ Metrónomo', 'Metrónomo: clic y pulso en la tab'),
    ];
    this.optEls = { tg: tgs, vol, sub: sub.input, countIn: countIn.input };
    const metpanel = el('span', { className: 'tc-metpanel' }, [vol, sub.label, countIn.label]);
    const opts = el('div', { className: 'tc-opts' }, [...tgs, metpanel]);
    const head = el('header', { className: 'tc-head' }, [
      back,
      el('div', { className: 'tc-titles' }, [this.titleEl, this.subEl]),
      this.modeSlot,
      opts,
    ]);

    // strip: chord now, strum pattern, chord next + beat dots
    this.chordEl = el('div', { className: 'tc-c', text: '–' });
    this.nextEl = el('b', { text: '' });
    this.pat = el('div', { className: 'tc-pat', attrs: { 'aria-label': 'Rasgueo del compás' } });
    this.dots = el('div', { className: 'tc-bdots', attrs: { 'aria-hidden': 'true' } });
    const strip = el('div', { className: 'tc-strip' }, [
      el('div', { className: 'tc-now' }, [el('small', { text: 'Ahora' }), this.chordEl]),
      this.pat,
      el('div', { className: 'tc-nx' }, [el('small', { text: 'Luego' }), this.nextEl, this.dots]),
    ]);

    // timing rule and Hop's line
    this.tick = el('b', { className: 'tick' });
    const rule = el('div', { className: 'tc-rule', attrs: { 'aria-hidden': 'true' } }, [
      el('i', { className: 'zone' }),
      el('i', { className: 'mid' }),
      this.tick,
      el('span', { className: 'l', text: '◂ pronto' }),
      el('span', { className: 'r', text: 'tarde ▸' }),
    ]);
    (rule.firstChild as HTMLElement).style.width = `${(40 / RULE_MS) * 50}%`;
    this.hop = hopElement('idle', 34, 'Hop, la mascota');
    this.say = el('p', { className: 'tc-say', attrs: { role: 'status' } });
    this.statusSlot = el('div', { className: 'tc-status' });
    const ruleRow = el('div', { className: 'tc-rulerow' }, [rule, el('div', { className: 'tc-coach' }, [this.hop.node, this.say]), this.statusSlot]);

    // ribbon
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.classList.add('tc-rib');
    this.ribBox = el('div', { className: 'tc-wrap' });
    this.altSlot = el('div', { className: 'tc-alt' });
    this.ribBox.append(svg, el('div', { className: 'tc-fl' }), el('div', { className: 'tc-fr' }), this.altSlot);
    this.ribbon = new Ribbon(svg, this.ribBox);

    // transport
    this.playBtn = button('▶', 'tc-play', 'Reproducir (barra espaciadora)', () => h.play());
    this.repeatBtn = button('⟲ Repetir', 'tc-ib', 'Repetir este compás en bucle', () => h.repeat());
    this.rail = el('div', { className: 'tc-rail', attrs: { role: 'group', 'aria-label': 'Compases' } });
    this.rail.addEventListener('click', (e) => {
      const i = (e.target as HTMLElement).dataset.i;
      if (i !== undefined) h.seekBar(Number(i));
    });
    this.speedSeg = el(
      'div',
      { className: 'tc-seg', attrs: { role: 'group', 'aria-label': 'Velocidad' } },
      SPEEDS.map((v) => {
        const b = button(`${Math.round(v * 100)}%`, '', `Velocidad ${Math.round(v * 100)} %`, () => h.speed(v));
        b.dataset.v = String(v);
        return b;
      }),
    );
    const foot = el('footer', { className: 'tc-foot' }, [
      button('⏮', 'tc-ib', 'Volver al principio', () => h.restart()),
      this.playBtn,
      this.repeatBtn,
      this.rail,
      this.speedSeg,
    ]);

    this.cnt = el('div', { className: 'tc-cnt', attrs: { 'aria-live': 'polite' } });
    const more = el('a', { className: 'tc-more', text: '▾ Resultados, mezclador y más opciones', attrs: { href: '#' } });
    more.addEventListener('click', (e) => {
      e.preventDefault();
      this.root.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    this.root = el('section', { className: 'tc' }, [head, strip, ruleRow, this.ribBox, foot, more, this.cnt]);
    this.applyOptions(false);
    this.setSpeed(1);

    new ResizeObserver(() => {
      if (this.resizeTimer !== null) clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.ribbon.build();
        this.ribbon.frame(this.lastTick);
      }, 120);
    }).observe(this.ribBox);
  }

  get options(): StageOptions {
    return { ...this.opts };
  }

  private applyOptions(notify: boolean): void {
    const o = this.opts;
    this.root.classList.toggle('no-chords', !o.chords);
    this.root.classList.toggle('no-fingers', !o.fingers);
    this.root.classList.toggle('met-on', o.met);
    for (const b of this.optEls.tg) {
      const on = Boolean(o[b.dataset.k as 'chords' | 'fingers' | 'met']);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    if (notify) {
      saveStageOptions(o);
      this.h.options({ ...o });
    }
  }

  setSong(title: string, sub: string): void {
    this.titleEl.textContent = title;
    this.subEl.textContent = sub;
    this.subEl.hidden = !sub;
  }

  setBackLabel(text: string): void {
    const b = this.root.querySelector<HTMLButtonElement>('.tc-back');
    if (b) b.textContent = `◂ ${text}`;
  }

  /** The tab to draw (null: no tab, the alt slot is shown instead). */
  setModel(model: RibbonModel | null): void {
    this.model = model;
    this.root.classList.toggle('no-tab', model === null);
    this.lastBar = -1;
    this.lastSlot = -2;
    this.lastBeat = -2;
    this.lastChord = '\u0000';
    this.lastNext = '\u0000';
    this.rail.replaceChildren(...(model?.bars ?? []).map((_, i) => el('i', { attrs: { 'data-i': String(i), title: `Compás ${i + 1}` } })));
    this.ribbon.setModel(model);
    this.setLoop(this.loop);
    this.frame(model?.bars[0]?.startTick ?? 0, false);
  }

  /** Called every animation frame with the song position. */
  frame(tick: number, playing: boolean): void {
    this.lastTick = tick;
    const m = this.model;
    if (!m || m.bars.length === 0) return;
    this.ribbon.frame(tick);
    const bi = barAt(m.bars, tick);
    const bar = m.bars[bi];
    if (bi !== this.lastBar) {
      this.lastBar = bi;
      this.buildPattern(bi);
      Array.from(this.rail.children).forEach((d, i) => {
        d.classList.toggle('p', i < bi);
        d.classList.toggle('now', i === bi);
      });
    }
    const chord = this.opts.chords ? (chordNameAt(m.chords, tick) ?? '–') : '–';
    if (chord !== this.lastChord) {
      this.lastChord = chord;
      this.chordEl.textContent = chord;
      this.chordEl.classList.toggle('long', chord.length > 3);
    }
    const next = nextChordAfter(m.chords, tick) ?? '';
    if (next !== this.lastNext) {
      this.lastNext = next;
      this.nextEl.textContent = next;
    }
    const inBar = Math.max(0, tick - bar.startTick);
    const slot = Math.floor(inBar / SLOT_TICKS);
    if (slot !== this.lastSlot) {
      this.lastSlot = slot;
      Array.from(this.pat.children).forEach((c, i) => c.classList.toggle('now', i === slot));
    }
    const beat = playing ? Math.floor(inBar / bar.beatTicks) : -1;
    if (beat !== this.lastBeat) {
      this.lastBeat = beat;
      Array.from(this.dots.children).forEach((d, i) => d.classList.toggle('on', i === beat));
    }
  }

  private buildPattern(bi: number): void {
    const m = this.model;
    if (!m) return;
    const bar = m.bars[bi];
    const slots = Math.max(1, Math.min(16, Math.round(bar.lengthTicks / SLOT_TICKS)));
    this.slotEvents = new Array<number | null>(slots).fill(null);
    let strums = 0;
    const end = bar.startTick + bar.lengthTicks;
    const marks: string[] = new Array<string>(slots).fill('·');
    for (const e of m.events) {
      if (e.tick < bar.startTick) continue;
      if (e.tick >= end) break;
      const s = Math.floor((e.tick - bar.startTick) / SLOT_TICKS);
      if (s >= slots || this.slotEvents[s] !== null) continue;
      this.slotEvents[s] = e.index;
      if (e.strum) {
        marks[s] = ARROW[e.strum];
        strums++;
      }
    }
    this.pat.classList.toggle('loose', strums === 0);
    this.pat.style.setProperty('--slots', String(slots));
    this.pat.replaceChildren(
      ...marks.map((mk, s) => {
        const off = s * SLOT_TICKS;
        const label = off % bar.beatTicks === 0 ? String(off / bar.beatTicks + 1) : bar.beatTicks === TICKS_PER_QUARTER ? 'y' : '';
        return el('div', { className: `sl${mk === '·' && strums > 0 ? ' rest' : ''}` }, [el('b', { text: mk }), el('i', { text: label })]);
      }),
    );
    this.dots.replaceChildren(...Array.from({ length: bar.beats }, (_, i) => el('i', { className: i === 0 ? 'a' : '' })));
    this.lastSlot = -2;
    this.lastBeat = -2;
  }

  /** A live result: colours the block, flashes the pattern slot and moves the timing rule. */
  result(eventIndex: number, kind: ResultKind, offsetMs: number | null): void {
    this.ribbon.result(eventIndex, kind);
    const s = this.slotEvents.indexOf(eventIndex);
    const cell = s >= 0 ? (this.pat.children[s] as HTMLElement | undefined) : undefined;
    if (cell) {
      cell.classList.remove('good', 'early', 'late', 'wrong');
      void cell.offsetWidth;
      cell.classList.add(kind);
      setTimeout(() => cell.classList.remove(kind), 650);
    }
    if (offsetMs !== null && kind !== 'wrong') {
      const ms = Math.max(-RULE_MS, Math.min(RULE_MS, offsetMs));
      this.tick.style.left = `${50 + (ms / RULE_MS) * 50}%`;
      this.tick.className = `tick ${kind}`;
      for (const a of this.tick.getAnimations()) a.cancel();
      this.tick.animate(
        [
          { transform: 'translateX(-50%) scale(1.6)', opacity: 1 },
          { transform: 'translateX(-50%) scale(1)', opacity: 1, offset: 0.2 },
          { transform: 'translateX(-50%) scale(1)', opacity: 0 },
        ],
        { duration: 900, fill: 'forwards' },
      );
    }
  }

  clearResults(): void {
    this.ribbon.clearResults();
  }

  setCurrent(eventIndex: number | null): void {
    this.ribbon.setCurrent(eventIndex);
  }

  setPlayState(state: 'stopped' | 'playing' | 'waiting', enabled = true): void {
    this.playBtn.disabled = !enabled;
    this.playBtn.textContent = state === 'playing' ? '❚❚' : state === 'waiting' ? '■' : '▶';
    const t = state === 'playing' ? 'Pausa (barra espaciadora)' : state === 'waiting' ? 'Terminar' : 'Reproducir (barra espaciadora)';
    this.playBtn.title = t;
    this.playBtn.setAttribute('aria-label', t);
  }

  setSpeed(v: number): void {
    for (const b of Array.from(this.speedSeg.children) as HTMLElement[]) {
      b.classList.toggle('on', Math.abs(Number(b.dataset.v) - v) < 1e-6);
    }
  }

  setLoop(range: { from: number; to: number } | null): void {
    this.loop = range;
    this.repeatBtn.classList.toggle('on', range !== null);
    this.repeatBtn.textContent = range
      ? range.from === range.to
        ? `⟲ Compás ${range.from + 1}`
        : `⟲ ${range.from + 1}–${range.to + 1}`
      : '⟲ Repetir';
    this.repeatBtn.title = range ? 'Quitar el bucle' : 'Repetir este compás en bucle';
    Array.from(this.rail.children).forEach((d, i) => d.classList.toggle('loop', range !== null && i >= range.from && i <= range.to));
  }

  /** Error rate 0..1 per bar (heat map on the bar rail), or null to hide it. */
  setHeat(heat: Map<number, number> | null): void {
    Array.from(this.rail.children).forEach((d, i) => {
      const r = heat?.get(i);
      (d as HTMLElement).style.boxShadow = r !== undefined && r > 0.05 ? `inset 0 -5px 0 rgba(229, 72, 62, ${(0.35 + 0.65 * Math.min(1, r)).toFixed(2)})` : '';
    });
  }

  /** Big count-in number (1, 2, 3...) or null to hide it. */
  showCount(n: number | null): void {
    this.cnt.textContent = n === null ? '' : String(n);
    this.cnt.classList.toggle('show', n !== null);
    Array.from(this.dots.children).forEach((d, i) => d.classList.toggle('on', n !== null && i === n - 1));
    if (n !== null) this.cnt.animate([{ transform: 'translate(-50%, -50%) scale(1.5)' }, { transform: 'translate(-50%, -50%) scale(1)' }], { duration: 280 });
  }

  setFeedback(text: string, kind: '' | 'good' | 'bad' = ''): void {
    this.say.textContent = text;
    this.say.className = `tc-say ${kind}`.trim();
    this.hop.set(kind === 'good' ? 'joy' : kind === 'bad' ? 'hmm' : 'idle');
  }

  setHopMood(m: HopMood): void {
    this.hop.set(m);
  }
}
