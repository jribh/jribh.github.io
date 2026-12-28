// A project page while it is read (not Nexus, which has its own): headings, text and pictures come in as the page brings them up, and a quote's
// line is drawn. All of it happens at the screen's lower edge and is over before the eyes get there; what is being read never moves. How each
// comes is in styles.css (.pd-waits, .pd-comes); this only says when.
//
// Nothing is hidden but what lies just below the screen: so a jump to anywhere (the end of the page, a heading of the side strip, a word
// searched for) finds everything there, as do printing and a page whose scripts failed. What was shown or passed stays as it is.
import { arrived } from './projectMedia.js';
import { lineKeeper } from './projectLines.js';

// (Guardian's pictures are one long picture in slices: any movement would show the cuts.)
const PIECES = '.pd-type-h2, .pd-type-h3, .pd-type-h4, .pd-type-section li, .pd-link-button, .lit-review-image, .pd-project-image:not(.pd-project-images-sequence *), .pj-next__copy';
const TEXTS = '.pd-type-section p.pd-type-body, .pd-type-quote'; // (these line by line)
const AHEAD = 0.6; // of a screen: how far below it things are made ready
const LINE = 56; // px above the screen's lower edge: past it, they come. (Never higher than the last words of a page can get.)
const LATE = 0.3; // of a screen above that line: the page went by too fast for it, so it is simply there
const ABOVE = '1000000px'; // (all that has been passed counts as reached)
const BEHIND = 70, LINE_BEHIND = 45, MOST = 140; // ms: from one to the next, from line to line, and no later than this however many come at once

/** scroller: what scrolls, null for the window; below(): how much of it lies out of sight at its foot, behind an iPhone's toolbar. Returns
 *  watch(root), for what is in root to come in. */
export function projectMotion(scroller = null, below = () => 0) {
  if (!('IntersectionObserver' in window) || navigator.connection?.saveData) return () => {};
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let lines = null, line = null, last = 0; // (last: when the one before sets off)
  const ready = (e) => { e.classList.add('pd-waits'); line.observe(e); };
  const near = new IntersectionObserver((entries) => {
    for (const { target: e, isIntersecting, boundingClientRect: r, rootBounds: b } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(e);
      const foot = b.bottom - (AHEAD / (1 + AHEAD)) * (b.height - parseFloat(ABOVE));
      if (r.top < foot || still.matches) continue; // (on the screen already)
      // A picture still on its way has an entrance of its own if it is late (projectMedia.js). If it is there in time, this one.
      if (e.matches('.is-coming')) { arrived(e).then(() => near.observe(e)); continue; }
      e.classList.remove('has-come');
      const split = e.matches(TEXTS) ? lines.split(e) : [];
      split.forEach(ready);
      if (!split.length || e.matches('.pd-type-quote')) ready(e);
    }
  }, { root: scroller, rootMargin: `${ABOVE} 0px ${100 * AHEAD}% 0px` });
  const come = (entries) => {
    const now = performance.now();
    for (const { target: e, isIntersecting, boundingClientRect: r, rootBounds: b } of entries) {
      if (!isIntersecting) continue;
      line.unobserve(e);
      e.classList.remove('pd-waits');
      const row = e.matches('.pd-lines > *');
      if (b.bottom - r.top > LATE * window.innerHeight || still.matches) { if (row) lines.there(e); continue; }
      last = Math.min(Math.max(now, last + (row ? LINE_BEHIND : BEHIND)), now + MOST);
      e.style.animationDelay = `${last - now}ms`;
      e.classList.add('pd-comes');
    }
  };
  const draw = () => {
    line?.disconnect();
    line = new IntersectionObserver(come, { root: scroller, rootMargin: `${ABOVE} 0px -${LINE + below()}px 0px` });
    scroller?.querySelectorAll('.pd-waits').forEach((e) => line.observe(e));
  };
  draw();
  if (below()) { // (Turned on its side, the phone has nothing there.)
    const upright = matchMedia('(orientation: portrait)'), turned = () => (scroller.isConnected ? draw() : upright.removeEventListener('change', turned));
    upright.addEventListener('change', turned);
  }
  const done = ({ target: e, animationName }) => {
    if (!animationName.startsWith('pd-')) return;
    e.classList.remove('pd-comes');
    e.style.removeProperty('animation-delay');
    if (e.matches('.pd-lines > *')) lines.there(e);
  };
  return (root) => {
    const texts = root.querySelectorAll(TEXTS), watched = (e) => near.observe(e);
    root.addEventListener('animationend', done);
    root.querySelectorAll(PIECES).forEach(watched);
    if (texts.length) lines = lineKeeper(root, texts, watched);
  };
}
