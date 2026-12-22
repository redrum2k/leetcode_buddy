import type { Mood } from './mood';

// Blink the firefly, drawn as plain SVG strings so the same art works in the
// side panel (React), in the page widget (no framework, Shadow DOM) and in
// scripts/gen-icons.mjs. No runtime, no images: about 2 kB per state.

const INK = '#1c1e2e';
const HEAD = '#30345a';
const WING = '#dcebff';
const OUT = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;
const FACE_LINE = `fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"`;

/** Colour of the lantern tail: this is the status light. */
export const TAIL: Record<Mood, string> = {
  idle: '#d6f45c',
  notice: '#e8ff7a',
  thinking: '#e8ff7a',
  celebrate: '#6fe39a',
  encourage: '#ffc56e',
  busy: '#9fd8ff',
  doze: '#c3c6d1',
  streak: '#ffd84d',
};

function openEyes(dx: number, dy: number, r = 2.3): string {
  return (
    `<circle cx="26" cy="24" r="4.6" fill="#fff"/><circle cx="38" cy="24" r="4.6" fill="#fff"/>` +
    `<circle cx="${26.5 + dx}" cy="${24.5 + dy}" r="${r}" fill="${INK}"/>` +
    `<circle cx="${37.5 + dx}" cy="${24.5 + dy}" r="${r}" fill="${INK}"/>`
  );
}

const EYES: Record<Mood, string> = {
  idle: openEyes(0, 0),
  notice: openEyes(0, -0.4, 2.9),
  thinking: openEyes(1.2, -2),
  celebrate: `<path d="M22 26 q4 -6 8 0 M34 26 q4 -6 8 0" ${FACE_LINE}/>`,
  encourage: openEyes(0, 0.6) + `<path d="M21.5 18.5 l6 -1.6 M42.5 18.5 l-6 -1.6" ${FACE_LINE} stroke-width="2"/>`,
  busy: openEyes(0, 1.8),
  doze: `<path d="M22 24 q4 4 8 0 M34 24 q4 4 8 0" ${FACE_LINE}/>`,
  streak: `<path d="M22 26 q4 -6 8 0 M34 26 q4 -6 8 0" ${FACE_LINE}/>`,
};

const SMILE = `<path d="M29 30 q3 2.5 6 0" ${FACE_LINE} stroke-width="1.8"/>`;
const GRIN = `<path d="M28 30 q4 5 8 0 z" fill="#ff8fa8"/>`;
const MOUTH: Record<Mood, string> = {
  idle: SMILE,
  notice: `<ellipse cx="32" cy="31.5" rx="1.8" ry="2.2" fill="#fff"/>`,
  thinking: `<path d="M29.5 31 h5" ${FACE_LINE} stroke-width="1.8"/>`,
  celebrate: GRIN,
  encourage: `<path d="M28.5 30 q3.5 3.5 7 0" ${FACE_LINE} stroke-width="1.8"/>`,
  busy: `<path d="M30 31 h4" ${FACE_LINE} stroke-width="1.8"/>`,
  doze: `<circle cx="32" cy="31" r="1.4" fill="#fff"/>`,
  streak: GRIN,
};

const WING_ANGLE: Record<Mood, number> = {
  idle: 25,
  notice: 38,
  thinking: 22,
  celebrate: 48,
  encourage: 30,
  busy: 30,
  doze: 8,
  streak: 48,
};

function extras(mood: Mood, tail: string): string {
  switch (mood) {
    case 'notice':
      return `<g class="bk-pop"><path d="M54 6 v8" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M54 6 v8" stroke="${tail}" stroke-width="3" stroke-linecap="round"/><circle cx="54" cy="20" r="2.6" fill="${tail}" stroke="${INK}" stroke-width="1.5"/></g>`;
    case 'thinking':
      return `<g class="bk-dots" fill="${tail}" stroke="${INK}" stroke-width="1.2"><circle cx="50" cy="12" r="2"/><circle cx="56" cy="7" r="2.6"/><circle cx="63" cy="1" r="3.2"/></g>`;
    case 'celebrate':
      return `<g class="bk-sparks" stroke="${tail}" stroke-width="2.6" stroke-linecap="round"><path d="M13 50 l-5 3"/><path d="M51 50 l5 3"/><path d="M32 60.5 v3.5"/><path d="M17.5 57 l-3 4"/><path d="M46.5 57 l3 4"/></g>`;
    case 'encourage':
      return `<path class="bk-pop" d="M53 9 c-2.6 -3.4 -7.4 0 -4.2 3.8 l4.2 4.2 l4.2 -4.2 c3.2 -3.8 -1.6 -7.2 -4.2 -3.8 z" fill="#ff8fa8" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
    case 'busy':
      return `<circle class="bk-ring" cx="32" cy="46" r="16.5" fill="none" stroke="${tail}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="14 12"/>`;
    case 'doze':
      return `<g class="bk-zz" fill="#8a8da0" font-family="system-ui, sans-serif" font-weight="800"><text x="47" y="14" font-size="10">z</text><text x="54" y="6" font-size="13">z</text></g>`;
    case 'streak': {
      const star = (x: number, y: number, s: number) =>
        `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -5 l1.4 3.6 l3.6 1.4 l-3.6 1.4 l-1.4 3.6 l-1.4 -3.6 l-3.6 -1.4 l3.6 -1.4 z" fill="${tail}" stroke="${INK}" stroke-width="${1.2 / s}" stroke-linejoin="round"/>`;
      return `<g class="bk-stars">${star(9, 50, 1.1)}${star(55, 48, 1.3)}${star(52, 8, 1)}${star(11, 12, 0.8)}</g>`;
    }
    default:
      return '';
  }
}

export interface BlinkOptions {
  /** White sticker edge so Blink reads on dark pages. On by default. */
  halo?: boolean;
  title?: string;
}

/** Full SVG markup for one mood. Animation hooks are the bk-* classes (see BLINK_CSS). */
export function blinkSvg(mood: Mood, { halo = true, title }: BlinkOptions = {}): string {
  const tail = TAIL[mood];
  const a = WING_ANGLE[mood];
  const lit = mood !== 'doze';
  const body =
    `<g class="bk-wing bk-wing-l"><ellipse cx="17" cy="33" rx="11" ry="6.5" transform="rotate(${-a} 24 34)" fill="${WING}" ${OUT}/></g>` +
    `<g class="bk-wing bk-wing-r"><ellipse cx="47" cy="33" rx="11" ry="6.5" transform="rotate(${a} 40 34)" fill="${WING}" ${OUT}/></g>` +
    `<ellipse class="bk-tail" cx="32" cy="46" rx="10.5" ry="11.5" fill="${tail}" ${OUT}/>` +
    `<path d="M24 12 q-3 -8 -8 -7 M40 12 q3 -8 8 -7" fill="none" ${OUT}/>` +
    `<circle cx="16" cy="5" r="2.4" fill="${tail}" ${OUT}/><circle cx="48" cy="5" r="2.4" fill="${tail}" ${OUT}/>` +
    `<circle cx="32" cy="24" r="14" fill="${HEAD}" ${OUT}/>`;
  const face =
    `<path d="M23 46 q9 3.5 18 0" fill="none" stroke="${INK}" stroke-width="1.5" opacity=".4" stroke-linecap="round"/>` +
    `<circle cx="21.5" cy="29" r="2" fill="#ff8fa8" opacity=".75"/><circle cx="42.5" cy="29" r="2" fill="#ff8fa8" opacity=".75"/>` +
    `<g class="bk-eyes">${EYES[mood]}</g>${MOUTH[mood]}`;
  return (
    `<svg class="bk-root" data-mood="${mood}" viewBox="-6 -8 76 78" xmlns="http://www.w3.org/2000/svg" ${title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"'}>` +
    `<g class="bk-body">` +
    (lit ? `<circle class="bk-glow" cx="32" cy="46" r="18" fill="${tail}" opacity=".3"/>` : '') +
    (halo ? `<g class="bk-halo">${body}</g>` : '') +
    body +
    face +
    `</g>${extras(mood, tail)}</svg>`
  );
}

/** Simplified mark for the 16px toolbar icon: head, eyes and lantern only. */
export function blinkIconSvg(size: number): string {
  if (size > 24) return blinkSvg('idle', { halo: false });
  return (
    `<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">` +
    `<ellipse cx="3.2" cy="8.6" rx="3" ry="1.9" transform="rotate(-25 3.2 8.6)" fill="${WING}" stroke="${INK}" stroke-width=".9"/>` +
    `<ellipse cx="12.8" cy="8.6" rx="3" ry="1.9" transform="rotate(25 12.8 8.6)" fill="${WING}" stroke="${INK}" stroke-width=".9"/>` +
    `<ellipse cx="8" cy="11.6" rx="3.4" ry="3.6" fill="${TAIL.idle}" stroke="${INK}" stroke-width="1"/>` +
    `<circle cx="8" cy="5.6" r="4.6" fill="${HEAD}" stroke="${INK}" stroke-width="1"/>` +
    `<circle cx="6.2" cy="5.6" r="1.5" fill="#fff"/><circle cx="9.8" cy="5.6" r="1.5" fill="#fff"/>` +
    `</svg>`
  );
}

/**
 * Motion for every mood. Shared by the panel and the page widget's shadow root.
 * Everything is transform/opacity only, and it all stops under reduced motion.
 */
export const BLINK_CSS = `
.bk-root { display:block; width:100%; height:100%; overflow:visible; }
.bk-halo * { fill:#fff !important; stroke:#fff !important; stroke-width:7px !important; }
.bk-body, .bk-wing, .bk-eyes, .bk-tail, .bk-glow, .bk-ring, .bk-pop, .bk-stars, .bk-sparks { transform-box:fill-box; transform-origin:center; }
.bk-body { animation:bk-bob 3.4s ease-in-out infinite; }
.bk-eyes { animation:bk-blink 5.2s infinite; }
.bk-wing-l { transform-origin:100% 60%; animation:bk-flap-l 2.6s ease-in-out infinite; }
.bk-wing-r { transform-origin:0% 60%; animation:bk-flap-r 2.6s ease-in-out infinite; }
.bk-glow { animation:bk-glow 3.4s ease-in-out infinite; }

[data-mood="notice"] .bk-body { animation:bk-perk .5s cubic-bezier(.3,1.6,.5,1) 1, bk-bob 3.4s ease-in-out .5s infinite; }
[data-mood="notice"] .bk-pop, [data-mood="encourage"] .bk-pop { animation:bk-pop .45s cubic-bezier(.3,1.6,.5,1) both; }
[data-mood="notice"] .bk-eyes, [data-mood="celebrate"] .bk-eyes, [data-mood="streak"] .bk-eyes, [data-mood="doze"] .bk-eyes { animation:none; }

[data-mood="thinking"] .bk-tail, [data-mood="thinking"] .bk-glow { animation:bk-pulse 1.1s ease-in-out infinite; }
[data-mood="thinking"] .bk-dots circle { animation:bk-pulse 1.2s ease-in-out infinite; }
[data-mood="thinking"] .bk-dots circle:nth-child(2) { animation-delay:.18s; }
[data-mood="thinking"] .bk-dots circle:nth-child(3) { animation-delay:.36s; }

[data-mood="celebrate"] .bk-body, [data-mood="streak"] .bk-body { animation:bk-hop .62s cubic-bezier(.3,.7,.4,1) 3; }
[data-mood="celebrate"] .bk-wing-l, [data-mood="streak"] .bk-wing-l { animation:bk-flap-l .22s ease-in-out infinite; }
[data-mood="celebrate"] .bk-wing-r, [data-mood="streak"] .bk-wing-r { animation:bk-flap-r .22s ease-in-out infinite; }
[data-mood="celebrate"] .bk-sparks { animation:bk-burst .9s ease-out 2 both; }
[data-mood="celebrate"] .bk-glow { animation:bk-flash 1s ease-out 2; }
[data-mood="streak"] .bk-stars { animation:bk-twinkle 1.2s ease-in-out infinite; }

[data-mood="encourage"] .bk-body { animation:bk-nod 1.6s ease-in-out 2, bk-bob 3.4s ease-in-out 3.2s infinite; }

[data-mood="busy"] .bk-wing-l { animation:bk-flap-l .16s linear infinite; }
[data-mood="busy"] .bk-wing-r { animation:bk-flap-r .16s linear infinite; }
[data-mood="busy"] .bk-ring { animation:bk-spin 1.6s linear infinite; }

[data-mood="doze"] .bk-body { animation:bk-breathe 4.6s ease-in-out infinite; }
[data-mood="doze"] .bk-wing { animation:none; }
[data-mood="doze"] .bk-zz text { animation:bk-zz 3.2s ease-in-out infinite; }
[data-mood="doze"] .bk-zz text:nth-child(2) { animation-delay:1.1s; }

@keyframes bk-bob { 50% { transform:translateY(-2.5px); } }
@keyframes bk-blink { 0%, 94%, 100% { transform:scaleY(1); } 97% { transform:scaleY(.1); } }
@keyframes bk-flap-l { 50% { transform:rotate(9deg); } }
@keyframes bk-flap-r { 50% { transform:rotate(-9deg); } }
@keyframes bk-glow { 50% { opacity:.16; } }
@keyframes bk-pulse { 50% { opacity:.3; } }
@keyframes bk-perk { 0% { transform:scale(.9); } 60% { transform:scale(1.1) translateY(-3px); } 100% { transform:scale(1); } }
@keyframes bk-pop { 0% { transform:scale(0); opacity:0; } 100% { transform:scale(1); opacity:1; } }
@keyframes bk-hop { 0%, 100% { transform:translateY(0) scale(1); } 15% { transform:translateY(1px) scale(1.06,.94); } 50% { transform:translateY(-8px) scale(.97,1.04); } }
@keyframes bk-burst { 0% { transform:scale(.5); opacity:0; } 35% { opacity:1; } 100% { transform:scale(1.35); opacity:0; } }
@keyframes bk-flash { 0% { opacity:.75; transform:scale(1.25); } 100% { opacity:.3; transform:scale(1); } }
@keyframes bk-twinkle { 50% { opacity:.35; transform:scale(.92); } }
@keyframes bk-nod { 0%, 100% { transform:rotate(0); } 25% { transform:rotate(-5deg); } 75% { transform:rotate(5deg); } }
@keyframes bk-spin { to { transform:rotate(360deg); } }
@keyframes bk-breathe { 50% { transform:scale(1.03,.97) translateY(1px); } }
@keyframes bk-zz { 0% { opacity:0; transform:translate(-2px,3px); } 40% { opacity:1; } 100% { opacity:0; transform:translate(3px,-5px); } }

@media (prefers-reduced-motion: reduce) {
  .bk-root * { animation:none !important; transition:none !important; }
}
`;
