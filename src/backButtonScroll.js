// "All projects" on phones (styles.css, .pj-btn): it steps aside as the page is read downwards and comes back on the way up; at the very top it is
// always there. Only opacity and a small move, by classes; out of sight it stays in the page for the keyboard and for VoiceOver.
// Over the project's banner it is words alone; past it, it has its glass (.pj-btn--past).
// A project scrolls the window when opened directly, or the overlay when opened from the home page.
import { scrollTurn, furthest } from './scrollTurn.js';

const TOP = 8; // px: the page's top
const MIDDLE = 30; // px: the button's middle, from the top of the page's area
const pages = new WeakMap(); // what scrolls -> { down, most, banner }

function onScroll(e) {
  const t = e.target;
  // The home page's stand-in scrollbar moves on every frame of a scroll, and has no button.
  if (t.id === 'smooth-scroll-scrollbar') return;
  const inOverlay = t instanceof Element;
  const buttons = inOverlay
    ? t.querySelectorAll('.project-details-content .pj-btn')
    : document.querySelectorAll('.project-details-content .pj-btn');
  // Read only for a button that needs it: it makes the browser lay the page out.
  if (!buttons.length) return;
  const y = inOverlay ? t.scrollTop : window.scrollY, el = inOverlay ? t : document.documentElement;
  let page = pages.get(el);
  if (!page) {
    pages.set(el, page = {
      down: scrollTurn(),
      most: furthest(() => el.scrollHeight - el.clientHeight),
      // How far the page has gone as the banner's lower edge passes the button. (An overlay can begin above the page's area: underBars.js.)
      banner: furthest(() => {
        const hero = (inOverlay ? el : document).querySelector('.project-details-hero:not(.pj-next__art)');
        return hero ? hero.offsetTop + hero.offsetHeight + (inOverlay ? el.getBoundingClientRect().top : 0) - MIDDLE : 0;
      }),
    });
  }
  const away = page.down(y, page.most()) && y > TOP, past = y > page.banner();
  buttons.forEach((b) => {
    // Window scroll on the home page must not touch a project open in the overlay.
    if (!inOverlay && b.closest('.project-overlay')) return;
    b.classList.toggle('pj-btn--past', past);
    if (away) b.classList.add('pj-btn--moves'); // (from its first move on: until then the page's own coming in has it, projectRouter.js)
    b.classList.toggle('pj-btn--away', away);
  });
}

// Scroll events don't bubble; capturing on the document sees the window's and the overlay's.
document.addEventListener('scroll', onScroll, { capture: true, passive: true });
document.addEventListener('focusin', (e) => e.target.closest?.('.pj-btn')?.classList.remove('pj-btn--away'));
