// One scroll feel for the whole site: the home page's transform scroll (smoothScroll.js), project pages
// opened over it (the overlay scroller), project pages opened directly, and the Nexus article.
//
// The page eases toward where the wheel sends it with exponential damping, measured in time rather than
// frames, so it feels the same at 60 Hz and 144 Hz. The time constant is short on purpose: it takes the
// edge off a wheel notch without the page trailing behind the hand.

/** Seconds for the page to cover ~63% of the remaining distance (~95% in three times this). */
export const SCROLL_TAU = 0.1;

/** Fraction of the remaining distance to cover this frame. */
export function scrollAlpha(dtSeconds) {
  const dt = Math.min(Math.max(dtSeconds || 0, 0), 0.05); // a long frame (tab switch) doesn't jump
  return 1 - Math.exp(-dt / SCROLL_TAU);
}

/** Wheel delta in pixels, whatever unit the browser reports. */
export function wheelDeltaPx(e) {
  if (e.deltaMode === 1) return e.deltaY * 16;
  if (e.deltaMode === 2) return e.deltaY * window.innerHeight;
  return e.deltaY;
}

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True if something between the wheel target and the scroller can still scroll this way on its own. */
function innerScrollerTakes(target, scroller, dy) {
  for (let n = target instanceof Element ? target : null; n && n !== scroller && n !== document.documentElement; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight + 1) continue;
    const oy = getComputedStyle(n).overflowY;
    if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;
    if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
  }
  return false;
}

/**
 * Smooth wheel scrolling for a natively scrolled element or the window. Keyboard, scrollbar, touch and
 * programmatic scrolls stay native; if one of them moves the page mid-glide, the glide gives way to it.
 * @param {Element|Window} scroller
 * @returns {{ reset(): void, destroy(): void }}
 */
export function smoothWheel(scroller) {
  const isWin = scroller === window;
  const el = isWin ? document.scrollingElement || document.documentElement : scroller;
  const getPos = () => (isWin ? window.scrollY : el.scrollTop);
  const getMax = () => Math.max(0, (isWin ? el.scrollHeight - window.innerHeight : el.scrollHeight - el.clientHeight));
  const setPos = (y) => { if (isWin) window.scrollTo(0, y); else el.scrollTop = y; };

  let target = 0, current = 0, written = 0, raf = 0, last = 0;

  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };

  const tick = (now) => {
    raf = 0;
    // Something else scrolled the page (keys, scrollbar, a link, the side rail): let it.
    if (Math.abs(getPos() - written) > 1.5) return;
    const a = scrollAlpha((now - last) / 1000);
    last = now;
    current += (target - current) * a;
    if (Math.abs(target - current) < 0.5) current = target;
    setPos(current);
    written = getPos();
    if (current !== target) raf = requestAnimationFrame(tick);
  };

  const onWheel = (e) => {
    if (e.defaultPrevented || e.ctrlKey) return;
    // During a page transition nothing scrolls the page being left.
    if (window.__navLock) { e.preventDefault(); return; }
    const dy = wheelDeltaPx(e);
    if (!dy || Math.abs(e.deltaX) > Math.abs(e.deltaY) || reduceMotion()) return;
    if (innerScrollerTakes(e.target, isWin ? null : el, dy)) return;
    e.preventDefault();
    if (!raf) {
      // Starting a glide: from wherever the page really is.
      current = written = getPos();
      target = current;
      last = performance.now();
    }
    target = Math.max(0, Math.min(getMax(), target + dy));
    if (!raf) raf = requestAnimationFrame(tick);
  };

  const node = isWin ? window : el;
  node.addEventListener('wheel', onWheel, { passive: false });
  return {
    reset: stop,
    destroy() { stop(); node.removeEventListener('wheel', onWheel); },
  };
}
