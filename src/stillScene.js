import darkUrl from './assets/still/dark.webp';
import redUrl from './assets/still/red.webp';
import lightUrl from './assets/still/light.webp';

// The scene as three pictures of the head before a plain sky, for a device that can't draw it: no WebGL, or so slow that
// even the lowest level of quality.js can't be watched. A last resort, never a choice of look. The page's own light goes
// on as ever (section 2's sun, the light at Contact); it is laid over in plain layers here, moved by transforms and
// opacity alone. The pictures are loaded only when it comes to this. Shot by tools/phone/film.mjs --only stills.

const FRAME = { x: 0, foot: 1, w: 36, h: 31 }; // what the pictures show, in the scene's units (STILL in film.mjs)
const PICTURES = { dark: darkUrl, red: redUrl, light: lightUrl };

export function createStillScene(canvas) {
  let on = false, root = null, sun = null, sky = null, box = '';
  const heads = {}, written = new Map();
  const set = (el, name, value) => { const k = written.get(el) || {}; if (k[name] !== value) { k[name] = value; written.set(el, k); el.style[name] = value; } };
  const layer = (name, tag = 'div') => { const el = document.createElement(tag); el.className = `scene-still__${name}`; root.appendChild(el); return el; };

  function build() {
    root = document.createElement('div');
    root.className = 'scene-still';
    root.setAttribute('aria-hidden', 'true');
    sky = layer('sky'); sun = layer('sun');
    for (const [name, url] of Object.entries(PICTURES)) { heads[name] = layer('head', 'img'); heads[name].alt = ''; heads[name].src = url; }
    canvas.after(root);
  }

  return {
    get on() { return on; },
    show() { if (on) return; on = true; if (!root) build(); root.hidden = false; canvas.style.visibility = 'hidden'; },
    hide() { if (!on) return; on = false; root.hidden = true; canvas.style.visibility = ''; },
    /**
     * @param {object} s
     * @param {THREE.OrthographicCamera} s.camera  @param {number} s.shiftX  the scene's shift to the side
     * @param {{x: number, y: number, r: number, none: boolean}} s.sun  section 2's (iridescence.js), in screen heights
     * @param {{d: number, l: number, i: number}} s.shares  how much of the picture each look has
     * @param {number} s.lit  0..1, the room's lights (the intro)  @param {number} s.calm  behind copy
     */
    update({ camera, shiftX, sun: at, shares, lit, calm }) {
      const w = window.innerWidth, h = window.innerHeight;
      const kx = w * camera.zoom / (camera.right - camera.left), ky = h * camera.zoom / (camera.top - camera.bottom);
      const midX = (camera.left + camera.right) / 2, midY = (camera.top + camera.bottom) / 2;
      const left = w / 2 + (FRAME.x - FRAME.w / 2 + shiftX - midX) * kx, foot = Math.min(0, h / 2 + (FRAME.foot - midY) * ky); // (never above the screen's foot, where the sweater would end in mid-air)
      const place = `${Math.round(FRAME.w * kx)}|${Math.round(FRAME.h * ky)}|${Math.round(foot)}`;
      if (place !== box) {
        box = place;
        for (const el of Object.values(heads)) { el.style.width = `${Math.round(FRAME.w * kx)}px`; el.style.height = `${Math.round(FRAME.h * ky)}px`; el.style.bottom = `${Math.round(foot)}px`; }
      }
      const back = 1 - 0.7 * calm;
      for (const el of Object.values(heads)) set(el, 'transform', `translate3d(${left.toFixed(1)}px, 0, 0)`);
      set(heads.dark, 'opacity', ((1 - shares.l) * lit * back).toFixed(3));
      set(heads.red, 'opacity', (shares.i * lit * back).toFixed(3));
      set(heads.light, 'opacity', (shares.l * lit * (1 - 0.4 * calm)).toFixed(3));
      set(sky, 'opacity', shares.l.toFixed(3));
      set(sun, 'visibility', at.none ? 'hidden' : 'visible');
      if (!at.none) set(sun, 'transform', `translate3d(${(w / 2 + at.x * h).toFixed(1)}px, ${(h * (1 - at.y)).toFixed(1)}px, 0) scale(${(at.r * h / 100).toFixed(4)})`);
    },
  };
}
