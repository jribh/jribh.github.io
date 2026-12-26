import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { afterLogo } from './logoTestAnim.js';
import { FILMED } from './layout.js';

gsap.registerPlugin(ScrollTrigger);

/**
 * Work section reveals, in the manner of the big cats grid (bigCatsReveal.js): each card is uncovered from
 * the bottom while it settles from a slight zoom, scrubbed with the scroll. Cards side by side follow each
 * other a little. The "+ — CASE STUDIES — +" headings draw their rules and turn in their pluses (as the
 * Nexus case study's header rows do), and the title rises.
 */

const getScroller = () => ((window.smoothScroll && window.smoothScroll.isRunning) ? '#content' : window);

// The two-up rows stack into one column at this width (styles.css, .work-card-row).
const STACKED = '(width <= 768px)';

/**
 * Uncovers `el` from the bottom by movement alone: a box as large as it, clipping what is in it, rises from below into its place
 * while `el` in it is held still against that. A clip-path did the same until 2026-12, but had the browser draw all of the card
 * again at every step, with shaders of their own on a first visit; a box only has to slide.
 * Only while it is part-way are the two layers of their own (on phones and tablets, always: phone.css): whole, the card is painted
 * with the page, crisply, at its final size. Returns how to undo it.
 */
export function uncover(el, { trigger, start, end, scrub, scale, stagger = 0 }) {
  const box = document.createElement('div');
  box.className = 'uncover';
  el.before(box);
  box.append(el);
  gsap.set(box, { yPercent: 100, force3D: false });
  gsap.set(el, { yPercent: -100, scale, transformOrigin: '50% 100%', force3D: false });
  const ease = gsap.parseEase('power3.out'), settle = gsap.parseEase('power2.out'), p = { t: 0 }, last = 1.1 + stagger;
  const put = gsap.quickSetter(box, 'yPercent'), hold = gsap.quickSetter(el, 'css');
  let layered = false;
  const tween = gsap.to(p, {
    t: last, ease: 'none', duration: 1,
    onUpdate() {
      const t = Math.max(0, p.t - stagger), up = 100 * (1 - ease(Math.min(1, t))), mid = p.t > 0 && p.t < last;
      if (!FILMED && mid !== layered) { layered = mid; box.style.willChange = el.style.willChange = mid ? 'transform' : ''; }
      put(up);
      hold({ yPercent: -up, scale: scale + (1 - scale) * settle(Math.min(1, t / 1.1)) });
    },
    scrollTrigger: { trigger, scroller: getScroller(), start, end, scrub, invalidateOnRefresh: true },
  });
  return () => { tween.scrollTrigger?.kill(); tween.kill(); box.replaceWith(el); gsap.set(el, { clearProps: 'transform,willChange' }); };
}

function revealCards() {
  const cards = gsap.utils.toArray('.work-cards .work-card');
  // Made again when the layout crosses the breakpoint. Side by side, both cards of a row follow the row, the second a little
  // behind. Stacked, each card is its own trigger: the row's top says nothing about where the lower card is.
  gsap.matchMedia().add({ stacked: STACKED, sideBySide: `not all and ${STACKED}` }, ({ conditions }) => {
    const undo = cards.map((card) => {
      const row = conditions.stacked ? null : card.closest('.work-card-row');
      const second = !!row && !!row.lastElementChild && row.lastElementChild.contains(card);
      return uncover(card, { trigger: row || card.parentElement, start: second ? 'top 88%' : 'top 94%', end: second ? 'top 38%' : 'top 46%', scrub: 0.8, scale: 1.08 });
    });
    return () => undo.forEach((f) => f());
  });
}

function revealHeadings() {
  gsap.utils.toArray('.work-heading').forEach((heading) => {
    const pluses = heading.querySelectorAll('.work-heading__plus');
    const rules = heading.querySelectorAll('.work-heading__rule');
    const title = heading.querySelector('.work-heading__title');
    gsap.set(pluses, { rotate: -180, autoAlpha: 0 });
    gsap.set(rules[0], { scaleX: 0, transformOrigin: '100% 50%' });
    gsap.set(rules[1], { scaleX: 0, transformOrigin: '0% 50%' });
    gsap.set(title, { autoAlpha: 0, y: 28 });
    gsap.timeline({
      scrollTrigger: {
        trigger: heading,
        scroller: getScroller(),
        start: 'top 92%',
        end: 'top 60%',
        scrub: 0.6,
        invalidateOnRefresh: true,
      },
    })
      .to(rules, { scaleX: 1, duration: 1, ease: 'power2.out' }, 0)
      .to(pluses, { rotate: 0, autoAlpha: 1, duration: 0.8, ease: 'power2.out' }, 0.1)
      .to(title, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.15);
  });
}

// The Spacetime card's waves, stars and rocket loop for ever (styles.css), on tracks two to four times the card's
// width. Paused while the card is well off screen, so they don't keep the compositor and its memory busy all the
// way down the page; they start again a little before it arrives.
function pauseOffscreenLoops() {
  const card = document.getElementById('work-card-spacetime');
  if (!card || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([e]) => card.classList.toggle('is-offscreen', !e.isIntersecting), { rootMargin: '50% 0px' }).observe(card);
}

function initWorkCardsAnimation() {
  pauseOffscreenLoops();
  revealCards();
  revealHeadings();
  ScrollTrigger.refresh();
}

// After smooth scroll has set up its scroller (as bigCatsReveal does).
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => afterLogo(initWorkCardsAnimation, 100));
} else {
  afterLogo(initWorkCardsAnimation, 100);
}

export { initWorkCardsAnimation };
