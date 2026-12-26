// The home page's side-strip context: its sections, followed through the smooth scroll (or the window on touch).
import { docOffsetTop } from './sideRail.js';
import { contactTop } from './contactPlace.js';

export function homeRailContext() {
  const q = (s) => document.querySelector(s);
  const items = [
    ['Intro', '#home'],
    ['Eye candy', '.content-section[data-section="2"]'],
    ['About', '#about'],
    ['Case studies', '#case-studies'],
    ['Exploratory', '#exploratory'],
    ['Big cats', '.big-cats-section'],
    ['Contact', '#contact'],
  ].map(([label, sel]) => ({ label, el: q(sel) })).filter((i) => i.el);

  const ss = () => window.smoothScroll;
  const smooth = () => ss() && !ss().isTouchDevice && ss().content;
  return {
    label: 'Jribh Shandilya',
    items,
    home: true,
    observe: () => q('#content'),
    getScroll: () => (smooth() ? ss().scrollCurrent : window.scrollY),
    getMax: () => (smooth() ? ss().content.scrollHeight : document.documentElement.scrollHeight) - window.innerHeight,
    topOf: (n) => docOffsetTop(n),
    placeOf: (n) => (n.id === 'contact' ? contactTop() : docOffsetTop(n)),
    scrollTo: (y) => {
      if (ss() && typeof ss().scrollTo === 'function') ss().scrollTo(y, 1100);
      else window.scrollTo({ top: y, behavior: 'smooth' });
    },
  };
}
