// "EYE CANDY" builds itself as it scrolls into view, the way BEYOND PRETTY below it does (beyondSvgAnim.js):
// the letters' outlines (Antonio 500, the heading's font) are revealed through a mask of pen strokes, and
// each stroke draws along its length with the scroll. The heading leads: it starts as it enters the screen
// and is complete by the time it reaches the middle, while BEYOND PRETTY is still drawing underneath.
// The real text stays in the heading for screen readers and as the fallback if this doesn't run.
import { EYE_CANDY } from './eyeCandyPaths.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Wide enough that the finished strokes cover every letter completely (250 is the measured minimum).
const STROKE_WIDTH = 280;
// Room around the cap height in the viewBox, for C's overshoot above and below.
const PAD = 30;

// Pen timing, in arbitrary units. A stroke takes longer the longer it is (but not proportionally, so long
// strokes move a little faster, as a hand does). Within a letter the next stroke starts before the last one
// ends; the next letter starts part-way through the current one.
const strokeDuration = (length) => 0.18 + 0.42 * Math.sqrt(length / EYE_CANDY.cap);
const STROKE_OVERLAP = 0.45; // next stroke starts when the current one is 55% drawn
const LETTER_LEAD = 0.4;     // next letter starts 40% into the current one, so two or three are in flight

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function buildSvg(maskId) {
  const { width, cap, outline, strokes } = EYE_CANDY;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'eyecandy-svg');
  svg.setAttribute('viewBox', `0 ${-PAD} ${width} ${cap + 2 * PAD}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const mask = document.createElementNS(SVG_NS, 'mask');
  mask.setAttribute('id', maskId);
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', String(-STROKE_WIDTH));
  mask.setAttribute('y', String(-PAD - STROKE_WIDTH));
  mask.setAttribute('width', String(width + 2 * STROKE_WIDTH));
  mask.setAttribute('height', String(cap + 2 * PAD + 2 * STROKE_WIDTH));
  const paths = strokes.map((s) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', s.d);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'white');
    p.setAttribute('stroke-width', String(STROKE_WIDTH));
    p.setAttribute('stroke-linecap', 'butt');
    p.setAttribute('stroke-linejoin', 'round');
    mask.appendChild(p);
    return p;
  });
  defs.appendChild(mask);
  svg.appendChild(defs);

  const glyphs = document.createElementNS(SVG_NS, 'path');
  glyphs.setAttribute('d', outline);
  glyphs.setAttribute('fill', 'currentColor');
  glyphs.setAttribute('mask', `url(#${maskId})`);
  svg.appendChild(glyphs);
  return { svg, paths };
}

/** Lays the strokes out in time: [{ path, length, start, duration }], with the total normalised to 1. */
function schedule(paths) {
  const items = EYE_CANDY.strokes.map((s, i) => {
    const length = paths[i].getTotalLength();
    return { path: paths[i], length, letter: s.letter, start: 0, duration: strokeDuration(length) };
  });
  let letterStart = 0;
  let letter = -1;
  let t = 0;
  for (const it of items) {
    if (it.letter !== letter) {
      // New letter: starts LETTER_LEAD into the previous letter's own span.
      if (letter >= 0) {
        const prev = items.filter((x) => x.letter === letter);
        const prevEnd = Math.max(...prev.map((x) => x.start + x.duration));
        letterStart = letterStart + (prevEnd - letterStart) * LETTER_LEAD;
      }
      letter = it.letter;
      t = letterStart;
    }
    it.start = t;
    t += it.duration * (1 - STROKE_OVERLAP);
  }
  const total = Math.max(...items.map((x) => x.start + x.duration));
  items.forEach((x) => { x.start /= total; x.duration /= total; });
  return items;
}

function init() {
  const heading = document.querySelector('.content-section[data-section="2"] .section-heading-eyecandy');
  if (!heading || heading.querySelector('.eyecandy-svg')) return;

  const label = document.createElement('span');
  label.className = 'eyecandy-label';
  label.textContent = heading.textContent.trim();
  const { svg, paths } = buildSvg('eyecandy-mask-' + Math.random().toString(36).slice(2, 9));
  heading.textContent = '';
  heading.append(label, svg);
  heading.classList.add('section-heading-eyecandy--svg');

  const items = schedule(paths);
  for (const it of items) {
    it.path.style.strokeDasharray = String(it.length);
    it.path.style.strokeDashoffset = String(it.length);
  }

  const render = (p) => {
    for (const it of items) {
      const local = easeInOut(clamp01((p - it.start) / it.duration));
      it.path.style.strokeDashoffset = String(it.length * (1 - local));
    }
  };

  const getY = () => {
    const ss = window.smoothScroll;
    if (ss && !ss.isTouchDevice && typeof ss.scrollCurrent === 'number') return ss.scrollCurrent;
    return window.scrollY || 0;
  };
  const topOf = (node) => { let y = 0; for (let n = node; n; n = n.offsetParent) y += n.offsetTop || 0; return y; };

  // From when the heading's centre is at 90% of the screen (clear of the phone's bottom nav, so the first
  // strokes aren't drawn behind it) until it reaches the middle. Linear: the pen keeps pace with the scroll,
  // and each stroke's own ease gives the motion its rhythm.
  const START = 0.9, END = 0.5;
  let lastY = -1, lastH = -1, lastP = -1;
  const tick = () => {
    requestAnimationFrame(tick);
    if (window.__projectOverlayOpen) return;
    const y = getY(), vh = window.innerHeight;
    if (y === lastY && vh === lastH) return;
    lastY = y; lastH = vh;
    const centre = topOf(heading) + heading.offsetHeight / 2 - y;
    const q = clamp01((vh * START - centre) / (vh * (START - END)));
    const p = REDUCED.matches ? 1 : q;
    if (Math.abs(p - lastP) < 0.0005) return;
    lastP = p;
    render(p);
  };
  render(0);
  requestAnimationFrame(tick);

  window.eyeCandyAnimationControls = { render, items };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
