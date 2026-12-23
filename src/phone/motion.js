// Small tools the phones' page moves with.
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Writes an inline style only when it changes. */
const written = new WeakMap();
export function setStyle(el, prop, value) {
  let was = written.get(el);
  if (!was) written.set(el, (was = {}));
  if (was[prop] !== value) { was[prop] = value; el.style[prop] = value; }
}

const EASE = 16; // 1/s: how closely the picture follows the thumb (it takes the steps out of the scroll events)

/**
 * Follows the scroll through a tall section whose stage is sticky: draw(p, now), p 0..1 from the section's top reaching the
 * top of the screen to its foot reaching the bottom. Runs only while p is moving (or draw says it still is), and only near
 * the screen. Layout is read on resize alone.
 */
export function follow(section, { draw, resize, still = false }) {
  let top = 0, travel = 1, p = -1, raf = 0, last = 0, near = false, width = 0;
  function measure() {
    top = section.getBoundingClientRect().top + window.scrollY;
    travel = Math.max(1, section.offsetHeight - (section.firstElementChild?.offsetHeight || window.innerHeight));
  }
  function step(now) {
    raf = 0;
    const to = clamp01((window.scrollY - top) / travel);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    p = p < 0 || still ? to : p + (to - p) * (1 - Math.exp(-EASE * dt));
    if (Math.abs(to - p) < 0.0004) p = to;
    const more = draw(p, now);
    if ((p !== to || more) && near) raf = requestAnimationFrame(step);
  }
  const poke = () => { if (!raf && near && !document.hidden) { last = performance.now() - 16; raf = requestAnimationFrame(step); } };
  const again = () => {
    // (Safari's bars come and go as a resize of the height alone: the stage is in svh, so nothing changes.)
    if (window.innerWidth !== width) { width = window.innerWidth; resize?.(); }
    measure(); poke();
  };
  measure(); width = window.innerWidth;
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) { measure(); poke(); } }, { rootMargin: '40% 0px' }).observe(section);
  window.addEventListener('scroll', poke, { passive: true });
  window.addEventListener('resize', again, { passive: true });
  document.addEventListener('visibilitychange', poke);
  document.fonts?.ready.then(again);
  return { poke, measure: again, get at() { return p; } };
}
