import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

import { picturesWanted } from './fetchPictures.js';
import { FILMED } from './layout.js';
import rings from './assets/cards/axis-rings.webp';

gsap.registerPlugin(ScrollTrigger);

/**
 * The AXIS and Enterprise cards' pictures are put together from pieces in an SVG (index.htm, tools/cards/render.mjs), so their parts
 * can move.
 * Scroll: details settle in while the card is uncovered (scrubbed, alongside workCardsAnimation.js), and a few
 * layers drift at their own depth as the card passes. No zooming inside the card on scroll; the card's own
 * reveal does that. Hover moves are CSS (styles.css, round 6), on
 * inner groups, so they never fight the transforms set here; the heatmap's flicker is the one hover done here.
 * Not on phones, which show the cards' own mobile pictures.
 *
 * On tablets the first drawing of a card has to be light. Safari draws a whole card in one frame, in the middle of a scroll, as the
 * first sliver of it is uncovered, and decodes its pictures there and then: Axis took 40 to 60 ms of an iPad's, and each of the others
 * lost it a frame or two. So their pictures are decoded beforehand (decodeAhead), and Axis's rings are one picture (putTogether).
 */

const getScroller = () => ((window.smoothScroll && window.smoothScroll.isRunning) ? '#content' : window);

function assemble(card) {
  return gsap.timeline({
    defaults: { ease: 'power3.out' },
    scrollTrigger: { trigger: card, scroller: getScroller(), start: 'top 92%', end: 'top 30%', scrub: 0.8, invalidateOnRefresh: true },
  });
}

/** Layers marked data-depth drift against the scroll while the card is on screen (in SVG units). */
function drift(card, layers, amount) {
  layers.forEach((el) => {
    const d = parseFloat(el.dataset.depth || '0') * amount;
    gsap.fromTo(el, { y: d }, {
      y: -d,
      ease: 'none',
      scrollTrigger: { trigger: card, scroller: getScroller(), start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
    });
  });
}

function axisCard(card) {
  const svg = card.querySelector('.axis-art');
  if (!svg) return;
  const cap = (side) => svg.querySelector(`.axis-cap--${side}`);
  assemble(card)
    .from(svg.querySelector('.axis-mark__hair'), { opacity: 0, duration: 0.4 }, 0.3)
    .from(cap('t'), { y: 34, opacity: 0, duration: 0.45 }, 0.34)
    .from(cap('b'), { y: -34, opacity: 0, duration: 0.45 }, 0.34)
    .from(cap('l'), { x: 34, opacity: 0, duration: 0.45 }, 0.38)
    .from(cap('r'), { x: -34, opacity: 0, duration: 0.45 }, 0.38)
    .from(svg.querySelector('.axis-plus'), { opacity: 0, duration: 0.5 }, 0.42)
    .from(svg.querySelectorAll('.axis-ui__in'), { y: 46, opacity: 0, stagger: 0.09, duration: 0.6 }, 0.2);
  drift(card, svg.querySelectorAll('.axis-ui'), 42);
}

function enterpriseCard(card) {
  const svg = card.querySelector('.ent-art');
  if (!svg) return;
  const cells = gsap.utils.toArray(svg.querySelectorAll('.ent-cells rect'));
  // The two lines run from left to right: each is uncovered that way, as if drawn (a box as wide as what is drawn of it).
  const draw = (sel) => { const box = svg.querySelector(sel); gsap.set(box, { attr: { width: 0 } }); return [box, { attr: { width: +box.dataset.width }, duration: 1, ease: 'power2.inOut' }]; };
  assemble(card)
    .from(svg.querySelector('.ent-grid'), { opacity: 0, duration: 0.5 }, 0)
    .to(...draw('.ent-line'), 0)
    .to(...draw('.ent-step'), 0.08)
    .from(svg.querySelector('.ent-area'), { opacity: 0, duration: 0.6, ease: 'power1.out' }, 0.45)
    .from(svg.querySelector('.ent-cursor'), { scaleY: 0, svgOrigin: '644.6 594', duration: 0.4 }, 0.82)
    .from(svg.querySelector('.ent-dot'), { scale: 0, svgOrigin: '644.732 220.889', duration: 0.3, ease: 'back.out(2.4)' }, 0.98)
    .from(svg.querySelector('.ent-future'), { opacity: 0, x: -24, duration: 0.45 }, 1.05)
    .from(svg.querySelector('.ent-range'), { opacity: 0, y: 14, duration: 0.45 }, 0.55)
    .from(cells, { opacity: 0, duration: 0.3, stagger: { each: 0.022, from: 'random' } }, 0.3);
  // The heatmap drifts; the three glows (2-6% opacity, ~650 units across) stay put: their few units of drift
  // couldn't be seen, but each move repainted the whole card, every frame it was on screen.
  drift(card, svg.querySelectorAll('.ent-cells'), 36);

  // Hover: the heatmap behaves like live data.
  const link = card.closest('a');
  if (!link || !window.matchMedia('(hover: hover)').matches) return () => {};
  let live = false;
  const flick = (cell) => {
    if (!live) return;
    gsap.to(cell, {
      attr: { 'fill-opacity': gsap.utils.random(0.05, 0.5) },
      duration: gsap.utils.random(0.3, 0.8),
      delay: gsap.utils.random(0, 0.45),
      ease: 'sine.inOut',
      onComplete: () => flick(cell),
    });
  };
  const start = () => { if (live) return; live = true; cells.forEach(flick); };
  const stop = () => { live = false; gsap.to(cells, { attr: { 'fill-opacity': 0.17 }, duration: 0.6, ease: 'sine.out', overwrite: true }); };
  link.addEventListener('mouseenter', start);
  link.addEventListener('focus', start);
  link.addEventListener('mouseleave', stop);
  link.addEventListener('blur', stop);
  return () => {
    live = false;
    link.removeEventListener('mouseenter', start);
    link.removeEventListener('focus', start);
    link.removeEventListener('mouseleave', stop);
    link.removeEventListener('blur', stop);
  };
}

/** The pieces, put in place: not on narrow layouts, which show a picture of their own and would download these for nothing.
 *  Axis's six rings, see-through pictures up to the size of the card, only move apart under a mouse: without one they are one, solid. */
function putTogether() {
  document.querySelectorAll('template.wc-art-parts').forEach((t) => {
    const [first, ...others] = FILMED ? t.content.querySelectorAll('.axis-ring') : [];
    if (first) { first.querySelector('image').setAttribute('href', rings); others.forEach((r) => r.remove()); }
    t.replaceWith(t.content);
  });
}

/** Each card's pictures decoded as it comes within a screen, off the page's thread and one after the other; the card is then drawn from
 *  that. (They are decoded once either way: it takes no more memory, only sooner.) */
function decodeAhead() {
  let last = Promise.resolve();
  const near = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      const photo = target.querySelector('.work-card-background'), url = photo && /url\("?([^")]+)"?\)/.exec(getComputedStyle(photo).backgroundImage)?.[1];
      for (const src of [...[...target.querySelectorAll('.wc-art image')].map((i) => i.getAttribute('href')), url].filter(Boolean)) {
        last = last.then(() => { const i = new Image(); i.src = src; return i.decode(); }).catch(() => {});
      }
    }
  }, { rootMargin: '100% 0px' });
  document.querySelectorAll('.work-cards .work-card-link').forEach((a) => near.observe(a));
  return () => near.disconnect();
}

async function initWorkCardArt() {
  await picturesWanted;
  const mm = gsap.matchMedia();
  mm.add('(width > 768px)', () => { putTogether(); return FILMED ? decodeAhead() : undefined; });
  mm.add('(width > 768px) and (prefers-reduced-motion: no-preference)', () => {
    const cleanups = [
      ...[...document.querySelectorAll('.work-cards .work-card-axis')].map(axisCard),
      ...[...document.querySelectorAll('.work-cards .work-card-enterprise')].map(enterpriseCard),
    ];
    ScrollTrigger.refresh();
    return () => cleanups.forEach((fn) => fn && fn());
  });
}

// After smooth scroll has set up its scroller (as workCardsAnimation.js does).
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initWorkCardArt, 120));
} else {
  setTimeout(initWorkCardArt, 120);
}
