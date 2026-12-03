/**
 * TabbitHop brand pieces: the logo (bunny with a pick-shaped head) and Hop, the mascot,
 * with its expressions. Static SVG built from constants (no user data goes in).
 */

export type HopMood = 'idle' | 'joy' | 'hmm' | 'sleep';

const NAVY = '#1E2A4A';
const TANG = '#FF7A2F';
const EAR_IN = '#FFB38A';
const HEAD = 'M32 22 C46 22 55 29 55 38 C55 49 43 58 32 62 C21 58 9 49 9 38 C9 29 18 22 32 22 Z';

function ears(tilt: number, inner = true): string {
  const l = `rotate(${-tilt} 23.5 27)`;
  const r = `rotate(${tilt} 40.5 27)`;
  return (
    `<rect x="18.5" y="2" width="10" height="27" rx="5" fill="${NAVY}" transform="${l}"/>` +
    `<rect x="35.5" y="2" width="10" height="27" rx="5" fill="${NAVY}" transform="${r}"/>` +
    (inner
      ? `<rect x="21" y="7" width="5" height="17" rx="2.5" fill="${EAR_IN}" transform="${l}"/>` +
        `<rect x="38" y="7" width="5" height="17" rx="2.5" fill="${EAR_IN}" transform="${r}"/>`
      : '')
  );
}

/** Head with the three tab lines. `outline` adds a soft edge so it reads on cream backgrounds. */
function head(outline: boolean): string {
  const stroke = outline ? ' stroke="#E3D2BC" stroke-width="1.6"' : '';
  return (
    `<path d="${HEAD}" fill="#FFF7EC"${stroke}/>` +
    '<g stroke="#E3D2BC" stroke-width="1"><line x1="12" y1="33" x2="52" y2="33"/>' +
    '<line x1="10.5" y1="39" x2="53.5" y2="39"/><line x1="12" y1="45" x2="52" y2="45"/></g>'
  );
}

const FACES: Record<HopMood, string> = {
  idle:
    `<circle cx="24.5" cy="37" r="3" fill="${NAVY}"/><circle cx="39.5" cy="37" r="3" fill="${NAVY}"/>` +
    '<circle cx="25.4" cy="36" r="1" fill="#fff"/><circle cx="40.4" cy="36" r="1" fill="#fff"/>' +
    `<path d="M29 45 Q32 48 35 45" fill="none" stroke="${NAVY}" stroke-width="2" stroke-linecap="round"/>` +
    `<ellipse cx="32" cy="42.5" rx="2.6" ry="1.8" fill="${TANG}"/>`,
  joy:
    `<path d="M21 38 Q24.5 33.5 28 38" fill="none" stroke="${NAVY}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M36 38 Q39.5 33.5 43 38" fill="none" stroke="${NAVY}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M27 45 Q32 52 37 45 Z" fill="${NAVY}"/>` +
    `<circle cx="18" cy="44" r="3" fill="${EAR_IN}" opacity=".7"/><circle cx="46" cy="44" r="3" fill="${EAR_IN}" opacity=".7"/>`,
  hmm:
    `<circle cx="26" cy="35.5" r="3" fill="${NAVY}"/><circle cx="41" cy="35.5" r="3" fill="${NAVY}"/>` +
    `<line x1="21" y1="30" x2="28" y2="29" stroke="${NAVY}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M29 47 L36 46" fill="none" stroke="${NAVY}" stroke-width="2" stroke-linecap="round"/>` +
    `<ellipse cx="32" cy="42.5" rx="2.6" ry="1.8" fill="${TANG}"/>`,
  sleep:
    `<path d="M21 37 Q24.5 40 28 37" fill="none" stroke="${NAVY}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M36 37 Q39.5 40 43 37" fill="none" stroke="${NAVY}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<ellipse cx="32" cy="44" rx="2.6" ry="1.8" fill="${TANG}"/>` +
    '<text x="50" y="18" font-family="sans-serif" font-weight="800" font-size="12" fill="#5C6683">z</text>' +
    '<text x="56" y="10" font-family="sans-serif" font-weight="800" font-size="8" fill="#5C6683">z</text>',
};

function earsFor(mood: HopMood): string {
  if (mood === 'joy') return ears(22);
  if (mood === 'sleep') {
    return (
      `<rect x="14" y="10" width="10" height="27" rx="5" fill="${NAVY}" transform="rotate(-60 19 30)"/>` +
      `<rect x="40" y="10" width="10" height="27" rx="5" fill="${NAVY}" transform="rotate(60 45 30)"/>`
    );
  }
  if (mood === 'hmm') {
    return (
      `<rect x="18.5" y="2" width="10" height="27" rx="5" fill="${NAVY}" transform="rotate(-12 23.5 27)"/>` +
      `<rect x="21" y="7" width="5" height="17" rx="2.5" fill="${EAR_IN}" transform="rotate(-12 23.5 27)"/>` +
      `<path d="M36 26 L44 8 Q48 2 52 6 Q55 10 50 14 L42 28 Z" fill="${NAVY}"/>`
    );
  }
  return ears(12);
}

/** SVG markup of Hop with the given mood (soft outline, for light backgrounds). */
export function hopSvg(mood: HopMood, size: number, label?: string): string {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return (
    `<svg class="hop hop-${mood}" width="${size}" height="${size}" viewBox="0 0 64 64" ${a11y}>` +
    earsFor(mood) +
    head(true) +
    FACES[mood] +
    '</svg>'
  );
}

/** The logo mark exactly as designed: no outline. */
export function logoSvg(size: number): string {
  return (
    `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">` +
    ears(12) +
    head(false) +
    FACES.idle +
    '</svg>'
  );
}

/** A span holding Hop; call `set` to change mood. */
export function hopElement(mood: HopMood, size: number, label?: string): {
  node: HTMLElement;
  set(m: HopMood): void;
} {
  const node = document.createElement('span');
  node.className = 'hop-wrap';
  const set = (m: HopMood): void => {
    node.innerHTML = hopSvg(m, size, label);
    node.dataset.mood = m;
  };
  set(mood);
  return { node, set };
}
