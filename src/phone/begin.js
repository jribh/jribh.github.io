// Phones' and tablets' page from here on: the footage scene, the opening and what waits for them.
import { createScene } from './scene.js';
import { createIntro } from './intro.js';
import { logoAnimationComplete, logoDrawn } from '../logoTestAnim.js';
import { fetchPictures, setPage } from '../fetchPictures.js';
import { createLogoCharm } from './logoCharm.js';
import { createTilt } from './tilt.js';
import { LIVE_ASKED, LIVE_MAY, createLive, liveReadout } from './live.js';
import { navSize } from './navSize.js';

/** @param {object} kit  the device's footage and how it frames it (kit.js, ../tablet/kit.js) */
export function begin(kit) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  // (What lies over the live scene as layers of the page is drawn in the phones' one.)
  for (const sel of ['#dark-overlay', '#blinds-overlay', '.screen-edge', '.screen-edge__tint', '.home-logo__img--soft', '.performance-hud', '.custom-cursor']) document.querySelectorAll(sel).forEach((el) => el.remove());

  if (kit.clearEdges) navSize(document.querySelector('.bottom-bar'));

  const logo = document.querySelector('.home-logo');
  let opening = false;
  // How the phone is held: the logo and the head turn with it.
  const tilt = logo && root.classList.contains('is-phone') ? createTilt() : null;
  const charm = tilt && createLogoCharm({ holder: logo, reduced, drawn: logoDrawn, tilt, busy: () => opening && !window.__startupDone });
  if (charm) logo.removeAttribute('aria-hidden');
  window.__logoCharm = charm; // (console: .status, .pose(20, 5))

  const intro = createIntro({ reduced, charm });
  const canvas = document.getElementById('artboard');
  const live = LIVE_MAY && tilt && !reduced ? createLive() : null;
  const scene = createScene({ canvas, kit, reduced, drawn: logoDrawn, until: logoAnimationComplete, told: intro.bar.set, looks: reduced ? null : tilt, live }) || stillPicture(canvas, root);
  window.__phoneScene = scene; // (console: .status)

  // The fonts too: the words behind the head are drawn from them once.
  const fonts = Promise.race([Promise.all(['400 40px Anton', '400 40px Antonio'].map((f) => document.fonts.load(f))).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  const loaded = Promise.all([scene.ready, fonts]);
  loaded.catch(() => {}).then(setPage).then(() => scene.lineFree).then(() => fetchPictures()); // (on a slow line the loop first, or it runs dry)
  intro.run({ loaded, scene, open: () => { opening = true; scene.start(); canvas.style.opacity = '1'; if (!scene.still) root.classList.add('scene-text'); } });

  // The real head (live.js): its files come behind the page's own, and he is made once the phone's tilt is there for him to answer.
  if (live) {
    window.__live = live; // (console: .status)
    if (LIVE_ASKED) liveReadout(live, () => (tilt.on ? 'tilt on' : 'tap the logo for tilt'));
    const opened = window.__startupDone ? Promise.resolve() : new Promise((r) => window.addEventListener('portfolio:startup-done', r, { once: true }));
    opened.then(() => loaded).catch(() => {}).then(() => scene.lineFree).then(async () => {
      if (!LIVE_ASKED) { await new Promise((r) => setTimeout(r, 2500)); live.ahead(); while (!tilt.on) await new Promise((r) => setTimeout(r, 400)); }
      scene.bringLive?.();
    });
  }

  // The logo above the head goes as the first screen does.
  if (logo) {
    let shown = 1;
    const fade = () => {
      const o = Math.max(0, Math.min(1, 1.15 - window.scrollY / Math.max(60, logo.offsetTop)));
      if (Math.abs(o - shown) < 0.01 && o !== 0 && o !== 1) return;
      if (o !== shown) { shown = o; logo.style.opacity = o; logo.style.visibility = o ? '' : 'hidden'; charm?.show(o > 0); }
    };
    window.addEventListener('scroll', fade, { passive: true });
    window.addEventListener('resize', fade, { passive: true }); // (turned upright, it is there again)
  }
}

/** No WebGL 2 (a device from before 2021): a picture of the head on the first screen, the rest of the page on black, its words
 *  its own (phone.css, html.no-scene). */
function stillPicture(canvas, root) {
  const state = {}, img = new Image();
  img.className = 'phone-still';
  img.alt = '';
  const ready = import('./still.js').then((m) => new Promise((r) => { img.onload = img.onerror = r; img.src = m.default; }));
  canvas.replaceWith(img);
  root.classList.add('no-scene');
  return { ready, state, start() {}, play() {}, kick() {}, still: true, status: 'still' };
}
