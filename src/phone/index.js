// Phones (index.htm, html.is-phone): the desktop's page, its words, layout, cards, reveals and form, with the head as footage
// in place of the live 3D scene (scene.js). So this is desktop.js's list without the scene, the cursor and the cards' moving
// drawings, which phones get as pictures. The order matters: smoothScroll.js first, projectRouter.js last.
import '../smoothScroll.js';
import '../gridToggle.js';
import '../textReveal.js';
import '../textAnimations.js';
import '../bigCatsReveal.js';
import '../workCardsAnimation.js';
import '../workCardTitles.js';
import '../contactCopy.js';
import '../contactForm.js';
import '../gsapButtonFlair.js';
import '../beyondSvgAnim.js';
import '../eyeCandyAnim.js';
import '../contactArrowAnimation.js';
import { fetchPictures } from './pictures.js';
import { createScene } from './scene.js';
import { createIntro } from './intro.js';
import { logoAnimationComplete } from '../logoTestAnim.js';
import '../index.js';
import '../projectRouter.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;

// (What lies over the live scene as layers of the page is drawn in the phones' one.)
for (const sel of ['#dark-overlay', '#blinds-overlay', '.screen-edge', '.home-logo__img--soft', '.performance-hud', '.custom-cursor']) document.querySelectorAll(sel).forEach((el) => el.remove());

const intro = createIntro({ reduced });
const canvas = document.getElementById('artboard');
const scene = createScene({ canvas, reduced, until: logoAnimationComplete }) || stillPicture();
window.__phoneScene = scene; // (console: .status)

// The fonts too: the words behind the head are drawn from them once.
const fonts = Promise.race([Promise.all(['400 40px Anton', '400 40px Antonio'].map((f) => document.fonts.load(f))).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
const loaded = Promise.all([scene.ready, fonts]);
loaded.catch(() => {}).then(fetchPictures);
intro.run({ loaded, scene, open: () => { scene.start(); canvas.style.opacity = '1'; if (!scene.still) root.classList.add('scene-text'); } });

/** No WebGL 2 (a phone from before 2021): a picture of the head on the first screen, the rest of the page on black, its words
 *  its own (phone.css, html.no-scene). */
function stillPicture() {
  const state = {}, img = new Image();
  img.className = 'phone-still';
  img.alt = '';
  const ready = import('./still.js').then((m) => new Promise((r) => { img.onload = img.onerror = r; img.src = m.default; }));
  canvas.replaceWith(img);
  root.classList.add('no-scene');
  return { ready, state, start() {}, play() {}, kick() {}, still: true, status: 'still' };
}

// The logo above the head goes as the first screen does.
const logo = document.querySelector('.home-logo');
if (logo) {
  let shown = 1;
  window.addEventListener('scroll', () => {
    const o = Math.max(0, Math.min(1, 1.15 - window.scrollY / Math.max(60, logo.offsetTop)));
    if (Math.abs(o - shown) < 0.01 && o !== 0 && o !== 1) return;
    if (o !== shown) { shown = o; logo.style.opacity = o; logo.style.visibility = o ? '' : 'hidden'; }
  }, { passive: true });
}
