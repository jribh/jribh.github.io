// "All projects" (allProjects.css), on every project's page, over the home page or by its own address, and on Nexus: it steps aside as the page is
// read downwards and comes back on the way up, with a finger, the wheel, the keys or the scrollbar; at the very top it is always there. Out of
// sight it stays in the page for the keyboard and for VoiceOver.
// It has its glass from where the page's first words pass behind it; above them there are only the banner and plain ground.
import { scrollTurn, furthest } from './scrollTurn.js';

const TOP = 8; // px: the page's top
const FIRST = '.project-details-content h1, .hero-inner > *'; // (Nexus: its drawing, over the headline)
const root = document.documentElement;
const pages = new WeakMap(); // what scrolls -> { down, most, words }

function follow(page) {
  const button = page.querySelector('.pj-btn');
  // (The home page's own scroll must not touch a project open over it.)
  if (!button || (button.closest('.project-overlay') || root) !== page) return;
  let at = pages.get(page);
  if (!at) {
    pages.set(page, at = {
      down: scrollTurn(),
      most: furthest(() => page.scrollHeight - (page === root ? window.innerHeight : page.clientHeight)),
      words: furthest(() => {
        const first = page.querySelector(FIRST), b = page.querySelector('.pj-btn');
        return first ? first.getBoundingClientRect().top + page.scrollTop - b.offsetTop - b.offsetHeight : 0;
      }),
    });
  }
  const y = page.scrollTop;
  button.classList.toggle('pj-btn--past', y > at.words());
  button.classList.toggle('pj-btn--away', at.down(y, at.most()) && y > TOP);
}

// Scroll events don't bubble; capturing on the document hears the window's and the overlay's.
document.addEventListener('scroll', (e) => follow(e.target === document ? root : e.target), { capture: true, passive: true });
follow(root); // (a page come back to stands where it was left)
