// The phones' page (index.htm, .ph): native scroll, no 3D scene, no animation library. Each part of it looks after itself.
import { opening } from './opening.js';
import { work } from './work.js';
import { glass } from './glass.js';
import { about } from './about.js';
import { contact } from './contact.js';
import { clamp01, setStyle } from './motion.js';

/** Big cats: each row slides by its own overhang while the section crosses the screen. */
function cats(section) {
  const rows = [...section.querySelectorAll('.ph-cats__row')];
  let raf = 0, near = false, spans = [];
  const measure = () => {
    const vw = document.documentElement.clientWidth;
    spans = rows.map((row) => ({ row, over: row.scrollWidth - vw, top: row.getBoundingClientRect().top + window.scrollY, h: row.offsetHeight, from: +row.dataset.from, to: +row.dataset.to }));
  };
  const step = () => {
    raf = 0;
    const y = window.scrollY, vh = window.innerHeight;
    for (const s of spans) {
      const p = clamp01((y + vh - s.top) / (vh + s.h));
      setStyle(s.row, 'transform', `translate3d(${((s.from + (s.to - s.from) * p) * s.over).toFixed(1)}px, 0, 0)`);
    }
  };
  const poke = () => { if (near && !raf) raf = requestAnimationFrame(step); };
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) { measure(); poke(); } }, { rootMargin: '30% 0px' }).observe(section);
  window.addEventListener('scroll', poke, { passive: true });
  window.addEventListener('resize', () => { measure(); poke(); }, { passive: true });
}

/** The nav's place, and the colour iOS paints its bars in (the page's background): both follow what is mid-screen. */
function whereabouts(root) {
  const html = document.documentElement, links = [...document.querySelectorAll('.ph-nav__link')];
  const on = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const key = e.target.dataset.ph;
      html.classList.toggle('is-under', key !== 'top');
      links.forEach((a) => { const here = a.dataset.for === key; a.classList.toggle('is-active', here); if (here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    }
  }, { rootMargin: '-50% 0px -50% 0px' });
  root.querySelectorAll('[data-ph]').forEach((n) => on.observe(n));
  const bars = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) html.style.setProperty('--ph-bars', e.target.dataset.bars);
  }, { rootMargin: '-50% 0px -50% 0px' });
  root.querySelectorAll('[data-bars]').forEach((n) => bars.observe(n));
  // Day: from half way up Contact's dawn.
  const body = root.querySelector('.ph-contact__body');
  new IntersectionObserver(([e]) => {
    const day = e.isIntersecting || e.boundingClientRect.top < 0;
    html.classList.toggle('is-ivory', day);
    if (day) html.style.setProperty('--ph-bars', '#EFE6DA');
  }, { rootMargin: '0px 0px 45% 0px' }).observe(body);
}

/**
 * Jumps from the nav: near by, a glide; further, one pass of the site's blinds (pageTransition.js), as between projects, not a
 * race past everything in between. Contact is where its day has come up.
 */
function jumps(reduced) {
  const place = (hash) => {
    const n = document.querySelector(hash);
    if (!n) return null;
    const top = n.getBoundingClientRect().top + window.scrollY;
    const dawn = n.querySelector('.ph-dawn');
    return dawn ? top + dawn.offsetHeight - dawn.firstElementChild.offsetHeight : top;
  };
  document.querySelector('.ph-nav').addEventListener('click', async (e) => {
    const a = e.target.closest('a[href^="#"]');
    const to = a && place(a.getAttribute('href'));
    if (to === null || to === undefined) return;
    e.preventDefault();
    if (reduced) { window.scrollTo(0, to); return; }
    if (Math.abs(to - window.scrollY) < window.innerHeight * 2.2) { window.scrollTo({ top: to, behavior: 'smooth' }); return; }
    const { runPageTransition } = await import('../pageTransition.js');
    runPageTransition({ color: '#E2311C', prepare: () => null, swap: () => { window.scrollTo(0, place(a.getAttribute('href'))); return null; } });
  });
}

const root = document.querySelector('.ph');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
opening(root.querySelector('.ph-open'), { reduced });
work(root.querySelector('.ph-work'), { reduced });
if (!reduced) { glass(root); about(root); }
contact(root.querySelector('.ph-contact'), { reduced });
cats(root.querySelector('.ph-cats'));
whereabouts(root);
jumps(reduced);
window.__startupDone = true; // (no intro to wait for: projectRouter.js)
// Projects open over the page (projectRouter.js). Not needed for the first paint; until it is in, their links are links.
const later = window.requestIdleCallback || ((f) => setTimeout(f, 600));
later(() => import('../projectRouter.js'), { timeout: 2500 });
