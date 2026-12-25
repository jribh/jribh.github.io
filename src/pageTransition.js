// Page transition between the home page and a project (and between projects): one pass of vertical blinds.
// The slats close left to right over the page being left, and without stopping (no logo, no pause beyond
// what loading needs) open left to right onto the destination, which is already live and scrollable.
import gsap from 'gsap';

const ID = 'page-transition-overlay';
const FAINT = 0.01; // not nothing: what can't be seen at all isn't painted

function slatCount() {
  return window.innerWidth <= 768 ? 8 : 14;
}

function ensureLayer() {
  let layer = document.getElementById(ID);
  const n = slatCount();
  if (layer && layer.childElementCount === n) return layer;
  if (!layer) {
    layer = document.createElement('div');
    layer.id = ID;
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  layer.textContent = '';
  layer.style.setProperty('--slats', String(n));
  for (let i = 0; i < n; i++) {
    const slat = document.createElement('div');
    slat.className = 'pt-slat';
    layer.appendChild(slat);
  }
  return layer;
}

const tween = (targets, vars) => new Promise((resolve) => gsap.to(targets, { ...vars, onComplete: resolve }));

/**
 * The destination, painted once behind the closed blinds (all but see-through, until its fade starts): its first painting can
 * hold the picture for a quarter of a second, which showed as a jerk when they were on their way open.
 */
async function painted(els) {
  if (!els.length) return;
  gsap.set(els, { autoAlpha: FAINT });
  const frame = () => new Promise((next) => requestAnimationFrame(next));
  const from = performance.now();
  let last = await frame(), even = 0;
  while (even < 3 && last - from < 600) { const t = await frame(); even = t - last < 24 ? even + 1 : 0; last = t; }
}

/**
 * prepare(): starts at once (fetch the page, load the frame) and resolves with whatever swap() needs.
 * swap(payload): runs when the screen is covered and prepare() is done; shows the destination and returns
 *   elements to fade in ({ hero, main } or { frame }), or nothing.
 * color: the blinds' colour (the project's), or the default near-black.
 */
export async function runPageTransition({ prepare, swap, color }) {
  const layer = ensureLayer();
  if (color) layer.style.setProperty('--pt-color', color);
  else layer.style.removeProperty('--pt-color');
  const slats = [...layer.children];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const each = reduced ? 0 : 0.026;
  const dur = reduced ? 0.01 : 0.46;

  gsap.killTweensOf(slats);
  gsap.set(slats, { scaleX: 0, transformOrigin: '0% 50%' });
  layer.style.display = '';
  layer.style.visibility = 'visible';
  // Covering: the page being left takes no clicks or scrolls.
  layer.style.pointerEvents = 'auto';

  const preparing = Promise.resolve()
    .then(prepare)
    .catch((err) => { console.warn('Page transition: loading failed', err); return null; });

  await tween(slats, { scaleX: 1, duration: dur, ease: 'power2.in', stagger: { each } });
  const payload = await preparing;
  const shown = (await swap(payload)) || {};
  await painted(Object.values(shown).filter(Boolean));

  // Opening: the destination is live, so let scrolls and taps through to it straight away.
  layer.style.pointerEvents = 'none';
  const fades = [];
  if (shown.hero) fades.push(gsap.fromTo(shown.hero, { autoAlpha: FAINT, y: 20 }, { autoAlpha: 1, y: 0, duration: 1.2, delay: 0.15, ease: 'power2.out' }));
  if (shown.main) fades.push(gsap.fromTo(shown.main, { autoAlpha: FAINT }, { autoAlpha: 1, duration: 1.2, delay: 0.3, ease: 'power2.out' }));
  if (shown.frame) fades.push(gsap.fromTo(shown.frame, { autoAlpha: FAINT, y: 20 }, { autoAlpha: 1, y: 0, duration: 1.2, delay: 0.15, ease: 'power2.out', clearProps: 'transform' }));

  gsap.set(slats, { transformOrigin: '100% 50%' });
  await tween(slats, { scaleX: 0, duration: dur + 0.08, ease: 'power2.out', stagger: { each } });
  layer.style.visibility = 'hidden';
  // Out of the page when idle: iOS 26 Safari colours the status bar area from the topmost fixed element at
  // the top edge, and this full-screen layer would win over the home page's top edge (.screen-edge__tint--top).
  layer.style.display = 'none';
}
