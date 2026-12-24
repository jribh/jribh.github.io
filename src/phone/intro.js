// Phones: the loading screen and the opening, as desktop has them (main.js startStartupSequence): the logo draws, the bar
// under it fills with what the scene needs, the head stands in the dark with its eyes shut, the lights come on and it opens
// them and comes up from looking down (a film: scene.js rise), and the page's navigation comes in.
import { gsap } from 'gsap';
import { createLoadBar } from '../loadProgress.js';
import { logoAnimationComplete, logoProgress } from '../logoTestAnim.js';

const DARK = 1.62;      // s in the dark before the lights (INTRO_DARK in main.js)
const LIDS = [2, 2, 3, 4, 5, 6, -1]; // without the film: the lids' pictures as the eyes open (head-lids.webp: shut to open)
const OPENS = 0.35;     // s they take
const ZOOM = 1.06;

export function createIntro({ reduced }) {
  const screen = document.querySelector('.loading-overlay--boot') || document.body.appendChild(document.createElement('div'));
  screen.className = 'loading-overlay';
  // (Without --boot the overlay is see-through, and lets taps through: styles.css.)
  screen.style.opacity = '1';
  screen.style.pointerEvents = 'auto';
  const content = document.createElement('div');
  content.className = 'loading-overlay__content';
  content.append(document.createElement('div')); // (the logo's place: logoTestAnim.js)
  const bar = createLoadBar(content, { reducedMotion: reduced, gate: logoProgress });
  screen.append(content);
  gsap.fromTo(content, { opacity: 0, y: 16 }, { opacity: 1, duration: reduced ? 0 : 0.2, delay: 0.1, ease: 'power2.out' });

  const root = document.documentElement;
  root.classList.add('is-loading'); // (the page can't be scrolled: phone.css)

  /** Runs once the scene has its pictures (loaded: a promise). open(): its first frame may be drawn. */
  async function run({ loaded, open, scene }) {
    loaded.then(() => { bar.set('model', 1); bar.set('hdri', 1); bar.set('files', 1); bar.set('ready', 1); });
    await Promise.all([loaded, logoAnimationComplete]);
    const { state } = scene;
    const nav = document.querySelector('.bottom-bar'), links = document.querySelectorAll('.navbar__link'), logo = document.querySelector('.home-logo__img');
    gsap.set(links, { opacity: 0, y: 8 });
    gsap.set(logo, { opacity: 0 });
    const rise = scene.rise;
    if (!reduced) { state.lit = 0; state.lid = rise ? -1 : LIDS[0]; state.zoom = ZOOM; }
    open();
    await bar.whenFull;
    // (Two frames for the first picture to be on the screen.)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.scrollTo(0, 0);
    const tl = gsap.timeline({ onUpdate: scene.kick });
    screen.style.pointerEvents = 'none';
    tl.to(screen, { opacity: 0, duration: 0.8, ease: 'power2.inOut' }, 0);
    tl.call(() => { screen.remove(); root.classList.remove('is-loading'); }, null, 0.8);
    const eyes = reduced ? 0.3 : DARK;
    if (!reduced) {
      if (rise) tl.call(rise.start, null, eyes - rise.ahead);
      else tl.call(() => scene.play(), null, eyes);
      tl.to(state, { lit: 1, duration: 0.45, ease: 'power1.out' }, eyes);
      const open = { t: 0 };
      if (!rise) tl.to(open, { t: LIDS.length - 1, duration: OPENS, ease: 'none', onUpdate: () => { state.lid = LIDS[Math.round(open.t)]; } }, eyes);
      tl.to(state, { zoom: 1, duration: 1.5, ease: 'power3.inOut' }, eyes + 0.175); // (with the head coming up)
    }
    const reveal = eyes + 1;
    tl.to(nav, { opacity: 1, visibility: 'visible', duration: 1.2, ease: 'power2.out' }, reveal);
    tl.to(links, { opacity: 1, y: 0, duration: 1.2, ease: 'power2.out', stagger: 0.12 }, reveal + 0.24);
    tl.to(logo, { opacity: 1, duration: 2.4, ease: 'power2.out' }, reveal + 0.36);
    tl.call(() => window.__siteRail?.release(), null, reveal + 0.45);
    tl.call(() => { window.__startupDone = true; window.dispatchEvent(new Event('portfolio:startup-done')); }, null, reveal + 0.5);
    await tl;
  }
  return { run, bar };
}
