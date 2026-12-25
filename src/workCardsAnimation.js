import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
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

// Phones (index.htm): the same reveal by movement alone. A box as large as the card, clipping what is in it, rises from below
// into the card's place while the card in it is held still against that, so it is uncovered from the bottom as by the clip.
// Safari redraws a card at every step of a changing clip-path; a box that moves it only has to slide.
export function uncover(el, { trigger, start, end, scrub, scale, stagger = 0 }) {
  const box = document.createElement('div');
  box.className = 'uncover';
  el.before(box);
  box.append(el);
  gsap.set(box, { yPercent: 100 });
  gsap.set(el, { yPercent: -100, scale, transformOrigin: '50% 100%' });
  const ease = gsap.parseEase('power3.out'), settle = gsap.parseEase('power2.out'), p = { t: 0 };
  const put = gsap.quickSetter(box, 'yPercent'), hold = gsap.quickSetter(el, 'css');
  gsap.to(p, {
    t: 1.1 + stagger, ease: 'none', duration: 1,
    onUpdate() {
      const t = Math.max(0, p.t - stagger), up = 100 * (1 - ease(Math.min(1, t)));
      put(up);
      hold({ yPercent: -up, scale: scale + (1 - scale) * settle(Math.min(1, t / 1.1)) });
    },
    scrollTrigger: { trigger, scroller: getScroller(), start, end, scrub, invalidateOnRefresh: true },
  });
}

function revealCards() {
  const cards = gsap.utils.toArray('.work-cards .work-card');
  if (FILMED) {
    // (Side by side, on tablets, the second of a pair follows the first a little behind.)
    const paired = !window.matchMedia(STACKED).matches;
    cards.forEach((card) => {
      const row = paired && card.closest('.work-card-row'), second = !!row && row.lastElementChild.contains(card);
      uncover(card, { trigger: row || card.parentElement, start: 'top 94%', end: 'top 46%', scrub: 0.8, scale: 1.08, stagger: second ? 0.12 : 0 });
    });
    return;
  }
  const mm = gsap.matchMedia();
  // Rebuilt when the layout crosses the breakpoint; matchMedia reverts the previous set-up first.
  mm.add({ stacked: STACKED, sideBySide: `not all and ${STACKED}` }, ({ conditions }) => {
    cards.forEach((card) => {
      // Side by side, both cards of a row follow the row, the second a little behind. Stacked, each card is
      // its own trigger: the row's top says nothing about where the lower card is.
      const row = conditions.stacked ? null : card.closest('.work-card-row');
      const second = !!row && !!row.lastElementChild && row.lastElementChild.contains(card);
      gsap.set(card, { clipPath: 'inset(100% 0% 0% 0%)', webkitClipPath: 'inset(100% 0% 0% 0%)', scale: 1.08, transformOrigin: '50% 100%', force3D: false });
      // While the reveal is part-way, the card is its own compositor layer, so its zoom is applied by the
      // compositor rather than repainted into the Work section's layer every frame. Hidden or whole, it goes
      // back to being painted with the page, rasterised once, crisply, at its final size (a layer would keep the
      // slightly larger scale it was first drawn at). The layer follows the reveal's progress, not GSAP's
      // per-tween 3D switch (force3D: false), which created and dropped the layer each time the scrub paused.
      let layered = false;
      const tl = gsap.timeline({
        onUpdate() {
          const p = tl.progress();
          const mid = p > 0 && p < 1;
          if (mid !== layered) { layered = mid; card.style.willChange = mid ? 'transform' : ''; }
        },
        defaults: { ease: 'power3.out', force3D: false },
        scrollTrigger: {
          trigger: row || card,
          scroller: getScroller(),
          start: second ? 'top 88%' : 'top 94%',
          end: second ? 'top 38%' : 'top 46%',
          scrub: 0.8,
          invalidateOnRefresh: true,
        },
      })
        .to(card, { clipPath: 'inset(0% 0% 0% 0%)', webkitClipPath: 'inset(0% 0% 0% 0%)', duration: 1 }, 0)
        .to(card, { scale: 1, duration: 1.1, ease: 'power2.out' }, 0);
    });
    // gsap.matchMedia reverts the tweens on a layout change; the layer hints go with them.
    return () => cards.forEach((card) => { card.style.willChange = ''; });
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
  document.addEventListener('DOMContentLoaded', () => setTimeout(initWorkCardsAnimation, 100));
} else {
  setTimeout(initWorkCardsAnimation, 100);
}

export { initWorkCardsAnimation };
