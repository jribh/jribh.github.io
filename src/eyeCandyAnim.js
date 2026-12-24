// "EYE CANDY" builds itself as it scrolls into view, alongside BEYOND PRETTY below it (beyondSvgAnim.js).
// Each letter (Antonio 500 outlines, the heading's font) is uncovered by one soft-edged wipe that runs down
// through it, top to bottom, and the letters follow each other from left to right, two or three in flight at
// once. One direction per letter: the earlier version drew each letter with several wide pen strokes running
// different ways, and their square ends cut across diagonals (the A, the Ys) so letters showed in slanted
// pieces mid-draw. Each wipe is confined to its own letter's column, so it never uncovers a neighbour.
// The heading leads: it starts as it enters the screen and is complete by the time it reaches the middle.
// The real text stays in the heading for screen readers and as the fallback if this doesn't run.
import { EYE_CANDY } from './eyeCandyPaths.js';
import { IS_PHONE } from './layout.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Room around the cap height in the viewBox, for C's overshoot above and below.
const PAD = 30;
// Soft leading edge of each wipe, in font units (the cap height is 1760).
const FEATHER = 520;
// Each letter's column reaches this far past its outline (the narrowest gap between letters is ~100).
const COLUMN_MARGIN = 36;
// Timing, as fractions of the whole build: one letter's wipe, and how far apart the letters start.
const LETTER_DURATION = 0.34;

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
// The phone layout shows the heading already built (the page's own copy is what's seen there; side by side the
// 3D scene's copy, sceneText.js, follows the build).
const STATIC = IS_PHONE ? { matches: true } : matchMedia('(width <= 768px)');
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** The outline's contours grouped into letters, left to right: [{ x0, x1 }] in font units. */
function letterColumns(svg) {
  const contours = EYE_CANDY.outline.split(/(?=M)/).map((d) => d.trim()).filter(Boolean);
  const boxes = contours.map((d) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
    const b = p.getBBox();
    p.remove();
    return { x0: b.x, x1: b.x + b.width };
  }).sort((a, b) => a.x0 - b.x0);
  const letters = [];
  for (const b of boxes) {
    const last = letters[letters.length - 1];
    if (last && b.x0 < last.x1) last.x1 = Math.max(last.x1, b.x1); // an inner contour (A, D)
    else letters.push({ ...b });
  }
  return letters;
}

function buildSvg(maskId) {
  const { width, cap, outline } = EYE_CANDY;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'eyecandy-svg');
  svg.setAttribute('viewBox', `0 ${-PAD} ${width} ${cap + 2 * PAD}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const mask = document.createElementNS(SVG_NS, 'mask');
  mask.setAttribute('id', maskId);
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '0');
  mask.setAttribute('y', String(-PAD));
  mask.setAttribute('width', String(width));
  mask.setAttribute('height', String(cap + 2 * PAD));
  defs.appendChild(mask);
  svg.appendChild(defs);

  const glyphs = document.createElementNS(SVG_NS, 'path');
  glyphs.setAttribute('d', outline);
  glyphs.setAttribute('fill', 'currentColor');
  glyphs.setAttribute('mask', `url(#${maskId})`);
  svg.appendChild(glyphs);
  return { svg, defs, mask };
}

/** One wipe per letter: a column filled with a gradient whose soft edge moves down it. */
function buildWipes(svg, defs, mask, maskId) {
  const top = -PAD, bottom = EYE_CANDY.cap + PAD;
  return letterColumns(svg).map((col, i) => {
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', `${maskId}-g${i}`);
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');
    grad.setAttribute('x1', '0');
    grad.setAttribute('x2', '0');
    for (const [offset, opacity] of [[0, 1], [1, 0]]) {
      const stop = document.createElementNS(SVG_NS, 'stop');
      stop.setAttribute('offset', String(offset));
      stop.setAttribute('stop-color', 'white');
      stop.setAttribute('stop-opacity', String(opacity));
      grad.appendChild(stop);
    }
    defs.appendChild(grad);
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', String(col.x0 - COLUMN_MARGIN));
    rect.setAttribute('width', String(col.x1 - col.x0 + 2 * COLUMN_MARGIN));
    rect.setAttribute('y', String(top));
    rect.setAttribute('height', String(bottom - top));
    rect.setAttribute('fill', `url(#${maskId}-g${i})`);
    mask.appendChild(rect);
    return { grad, rect, top, bottom };
  });
}

function init() {
  const heading = document.querySelector('.content-section[data-section="2"] .section-heading-eyecandy');
  if (!heading || heading.querySelector('.eyecandy-svg')) return;

  const label = document.createElement('span');
  label.className = 'eyecandy-label';
  label.textContent = heading.textContent.trim();
  const maskId = 'eyecandy-mask-' + Math.random().toString(36).slice(2, 9);
  const { svg, defs, mask } = buildSvg(maskId);
  heading.textContent = '';
  heading.append(label, svg);
  heading.classList.add('section-heading-eyecandy--svg');

  // Columns are measured from the outline, so the SVG has to be in the page first.
  const wipes = buildWipes(svg, defs, mask, maskId);
  const n = wipes.length;
  const lead = n > 1 ? (1 - LETTER_DURATION) / (n - 1) : 0;

  const render = (p) => {
    wipes.forEach((w, i) => {
      const local = easeInOut(clamp01((p - i * lead) / LETTER_DURATION));
      // The soft edge travels from just above the letter to just below it.
      const edge = w.top + local * (w.bottom - w.top + FEATHER);
      w.grad.setAttribute('y1', String(edge - FEATHER));
      w.grad.setAttribute('y2', String(edge));
      w.rect.style.visibility = local > 0 ? '' : 'hidden';
    });
    svg.__drawn = (svg.__drawn || 0) + 1; // the 3D scene's copy redraws (sceneText.js)
  };

  const getY = () => {
    const ss = window.smoothScroll;
    if (ss && !ss.isTouchDevice && typeof ss.scrollCurrent === 'number') return ss.scrollCurrent;
    return window.scrollY || 0;
  };
  const topOf = (node) => { let y = 0; for (let n = node; n; n = n.offsetParent) y += n.offsetTop || 0; return y; };

  // From when the heading's centre is at 90% of the screen (clear of the phone's bottom nav, so the first
  // letters aren't drawn behind it) until it reaches the middle. Linear: the build keeps pace with the
  // scroll, and each letter's own ease gives the motion its rhythm.
  const START = 0.9, END = 0.5;

  // (Leaving through the top, it blurs away in the 3D scene: sceneText.js.)
  // Where the words are, read from layout at most every half second: between other scripts' changes to the page,
  // each read made the browser lay it out again in the middle of the frame.
  let place = null;
  const centreOf = (vh) => {
    const now = performance.now();
    if (!place || now - place.at > 500 || place.vh !== vh || place.w !== window.innerWidth) {
      place = { at: now, vh, w: window.innerWidth, centre: topOf(heading) + heading.offsetHeight / 2 };
    }
    return place.centre;
  };

  let lastY = -1, lastH = -1, lastP = -1;
  const tick = () => {
    requestAnimationFrame(tick);
    if (window.__projectOverlayOpen) return;
    if (STATIC.matches) {
      if (lastP !== 1) { lastP = 1; lastY = -1; render(1); }
      return;
    }
    const y = getY(), vh = window.innerHeight;
    if (y === lastY && vh === lastH) return;
    lastY = y; lastH = vh;
    const centre = centreOf(vh) - y;
    const q = clamp01((vh * START - centre) / (vh * (START - END)));
    const p = REDUCED.matches ? 1 : q;
    if (Math.abs(p - lastP) < 0.0005) return;
    lastP = p;
    render(p);
  };
  if (STATIC.matches) { lastP = 1; render(1); } else render(0);
  if (!IS_PHONE) requestAnimationFrame(tick);

  window.eyeCandyAnimationControls = { render, wipes };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
