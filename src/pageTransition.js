// Page transition between the home page and a project (and between projects): one pass of vertical blinds.
// The slats close left to right over the page being left, and without stopping (no logo, no pause beyond
// what loading needs) open left to right onto the destination, which is already live and scrollable. If that takes longer than a
// moment, the closed blinds say what is coming, over the loading screen's bar: a plain coloured screen looked stuck.
import gsap from 'gsap';
import { createLoadBar } from './loadProgress.js';

const ID = 'page-transition-overlay';
const FAINT = 0.01; // not nothing: what can't be seen at all isn't painted
const SAY_AFTER = 280;  // ms the blinds stand closed before they say what is coming
const BANNER_MS = 5000; // the longest they wait for the banner: after that it fades in when it comes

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

/** What is coming, on the closed blinds: its kind, its name and the bar. tell(share), land() (the bar runs into the end), away(). */
function waiting(layer, label, reduced) {
  let el = null, bar = null, share = 0, pace = 0;
  const timer = label && setTimeout(() => {
    el = document.createElement('div');
    el.className = 'pt-wait';
    el.setAttribute('role', 'status');
    for (const [part, text] of [['kind', label.kind], ['name', label.name]]) {
      const line = document.createElement('div');
      line.className = `pt-wait__${part}`;
      line.textContent = text;
      el.appendChild(line);
    }
    layer.removeAttribute('aria-hidden');
    layer.appendChild(el);
    bar = createLoadBar(el, { reducedMotion: reduced });
    // (Between one file and the next there is nothing to tell: it goes on by the clock, ever more slowly, or it would stand near the start.)
    const from = performance.now(), step = () => { const far = 1 - (1 - share) * Math.exp(-(performance.now() - from + 200) / 2600); for (const part of ['model', 'hdri', 'files']) bar?.set(part, far); };
    step();
    pace = setInterval(step, 150);
    requestAnimationFrame(() => el?.classList.add('is-on'));
  }, SAY_AFTER);
  return {
    tell(v) { share = v; },
    land() {
      clearTimeout(timer);
      clearInterval(pace);
      if (!bar) return null;
      for (const part of ['model', 'hdri', 'files', 'ready']) bar.set(part, 1);
      return bar.whenFull;
    },
    async away() {
      clearTimeout(timer);
      if (!el) return;
      await tween(el, { autoAlpha: 0, duration: reduced ? 0.01 : 0.16, ease: 'power1.in' });
      el.remove();
      el = bar = null;
      layer.setAttribute('aria-hidden', 'true');
    },
  };
}

/**
 * prepare(tell): starts at once (fetch the page, load the frame) and resolves with whatever swap() needs. tell(share): how far it is.
 * swap(payload): runs when the screen is covered and prepare() is done; shows the destination and returns
 *   elements to fade in ({ hero, main } or { frame }), with a promise for the banner (ready), or nothing.
 * color: the blinds' colour (the project's), or the default near-black.
 * label: { kind, name }: what is coming, said if it takes a while.
 */
export async function runPageTransition({ prepare, swap, color, label }) {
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

  let share = 0, wait = null;
  const tell = (v) => { share = v; wait?.tell(v); };
  const preparing = Promise.resolve()
    .then(() => prepare(tell))
    .catch((err) => { console.warn('Page transition: loading failed', err); return null; });

  await tween(slats, { scaleX: 1, duration: dur, ease: 'power2.in', stagger: { each } });
  wait = waiting(layer, label, reduced);
  tell(share);
  const payload = await preparing;
  const shown = (await swap(payload)) || {};
  if (shown.ready) { tell(0.6); await Promise.race([shown.ready, new Promise((r) => setTimeout(r, BANNER_MS))]); }
  await Promise.all([wait.land(), painted([shown.hero, shown.main, shown.frame].filter(Boolean))]);
  await wait.away();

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
