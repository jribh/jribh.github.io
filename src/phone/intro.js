// Phones: the loading screen and the opening, as desktop has them (main.js startStartupSequence): the logo draws, the bar
// under it fills with what the scene needs, the head stands in the dark with its eyes shut, the lights come on and it opens
// them and comes up from looking down (a film: scene.js rise), and the page's navigation comes in.
import { gsap } from 'gsap';
import { createLoadBar } from '../loadProgress.js';
import { logoDrawn, logoProgress, logoIsDrawn } from '../logoTestAnim.js';

const DARK = 0.87;      // s in the dark before the lights (INTRO_DARK in main.js: at + hold)
const LIDS = [2, 2, 3, 4, 5, 6, -1]; // without the film: the lids' pictures as the eyes open (head-lids.webp: shut to open)
const OPENS = 0.35;     // s they take
const ZOOM = 1.06;

/** charm: the logo above the head (logoCharm.js), if it is one. */
export function createIntro({ reduced, charm }) {
  const screen = document.querySelector('.loading-overlay--boot') || document.body.appendChild(document.createElement('div'));
  screen.className = 'loading-overlay';
  // (Without --boot the overlay is see-through, and lets taps through: styles.css.)
  screen.style.opacity = '1';
  screen.style.pointerEvents = 'auto';
  // (The logo is in there, drawing itself since the first paint: index.htm.)
  const bar = createLoadBar(screen.querySelector('.loading-overlay__content') || screen, { reducedMotion: reduced, gate: logoProgress, drawn: logoIsDrawn });

  const root = document.documentElement;
  root.classList.add('is-loading'); // (the page can't be scrolled: phone.css)

  /** Runs once the scene has its pictures (loaded: a promise). open(): its first frame may be drawn. */
  async function run({ loaded, open, scene }) {
    // (The scene feeds the bar as its files come in: begin.js. It is built once the logo is drawn, and its first picture made: only
    // then does the bar run into the end, so the opening follows without a wait at a full bar.)
    await Promise.all([loaded, logoDrawn]);
    const { state } = scene;
    const nav = document.querySelector('.bottom-bar'), links = document.querySelectorAll('.navbar__link'), logo = document.querySelectorAll('.home-logo > :not(button)');
    gsap.set(links, { opacity: 0, y: 8 });
    gsap.set(logo, { opacity: 0 });
    const rise = scene.rise;
    if (!reduced) { state.lit = 0; state.lid = rise ? -1 : LIDS[0]; state.zoom = ZOOM; }
    open();
    // (Two frames for the first picture to be on the screen.)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (const part of ['model', 'hdri', 'files', 'ready']) bar.set(part, 1);
    await bar.whenFull;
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
    if (charm && !reduced) tl.call(charm.appear, null, reveal + 0.36);
    if (charm) tl.call(charm.wake, null, reveal + 1.6); // (the head has been up for a second: one thing after the other)
    tl.call(() => window.__siteRail?.release(), null, reveal - 0.4); // (as main.js)
    tl.call(() => { window.__startupDone = true; window.dispatchEvent(new Event('portfolio:startup-done')); }, null, reveal + 0.5);
    await tl;
  }
  return { run, bar };
}
