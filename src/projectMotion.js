// A project page while it is read (not Nexus, which has its own): headings and pictures come in as the page brings them up, and a quote's
// line is drawn. The words themselves never move or wait. How each comes is in styles.css (.pd-waits, .pd-comes); this only says when.
//
// Nothing is hidden but what lies just below the screen: so a jump to anywhere (the end of the page, a heading of the side strip, a word
// searched for) finds everything there, as do printing and a page whose scripts failed. What was shown or passed stays as it is.
import { arrived } from './projectMedia.js';

// (Guardian's pictures are one long picture in slices: any movement would show the cuts.)
const MOVES = '.pd-type-h2, .pd-type-h3, .pd-type-h4, .pd-type-quote, .lit-review-image, .pd-project-image:not(.pd-project-images-sequence *), .pj-next__copy';
const AHEAD = 0.6; // of a screen: how far below it things are made ready
const LINE = 56; // px above the screen's lower edge: past it, they come. (Never higher than the last words of a page can get.)
const LATE = 0.3; // of a screen above that line: the page went by too fast for it, so it is simply there
const ABOVE = '1000000px'; // (all that has been passed counts as reached)

/** scroller: what scrolls, null for the window. Returns watch(root), for what is in root to come in. */
export function projectMotion(scroller = null) {
  if (!('IntersectionObserver' in window)) return () => {};
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const near = new IntersectionObserver((entries) => {
    for (const { target: e, isIntersecting, boundingClientRect: r, rootBounds: b } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(e);
      const foot = b.bottom - (AHEAD / (1 + AHEAD)) * (b.height - parseFloat(ABOVE));
      if (r.top < foot || still.matches) continue; // (on the screen already)
      // A picture still on its way has an entrance of its own if it is late (projectMedia.js). If it is there in time, this one.
      if (e.matches('.is-coming')) { arrived(e).then(() => near.observe(e)); continue; }
      e.classList.remove('has-come');
      e.classList.add('pd-waits');
      line.observe(e);
    }
  }, { root: scroller, rootMargin: `${ABOVE} 0px ${100 * AHEAD}% 0px` });
  const line = new IntersectionObserver((entries) => {
    let n = 0;
    for (const { target: e, isIntersecting, boundingClientRect: r, rootBounds: b } of entries) {
      if (!isIntersecting) continue;
      line.unobserve(e);
      e.classList.remove('pd-waits');
      if (b.bottom - r.top > LATE * window.innerHeight || still.matches) continue;
      e.style.setProperty('--behind', n++); // (side by side, one just behind the other)
      e.classList.add('pd-comes');
    }
  }, { root: scroller, rootMargin: `${ABOVE} 0px -${LINE}px 0px` });
  const done = (ev) => { if (ev.animationName.startsWith('pd-')) { ev.target.classList.remove('pd-comes'); ev.target.style.removeProperty('--behind'); } };
  return (root) => {
    root.addEventListener('animationend', done);
    root.querySelectorAll(MOVES).forEach((e) => near.observe(e));
  };
}
