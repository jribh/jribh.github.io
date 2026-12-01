import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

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

function revealCards() {
  const cards = gsap.utils.toArray('.work-cards .work-card');
  const mm = gsap.matchMedia();
  // Rebuilt when the layout crosses the breakpoint; matchMedia reverts the previous set-up first.
  mm.add({ stacked: STACKED, sideBySide: `not all and ${STACKED}` }, ({ conditions }) => {
    cards.forEach((card) => {
      // Side by side, both cards of a row follow the row, the second a little behind. Stacked, each card is
      // its own trigger: the row's top says nothing about where the lower card is.
      const row = conditions.stacked ? null : card.closest('.work-card-row');
      const second = !!row && !!row.lastElementChild && row.lastElementChild.contains(card);
      gsap.set(card, { clipPath: 'inset(100% 0% 0% 0%)', webkitClipPath: 'inset(100% 0% 0% 0%)', scale: 1.08, transformOrigin: '50% 100%' });
      gsap.timeline({
        defaults: { ease: 'power3.out' },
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

function initWorkCardsAnimation() {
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
