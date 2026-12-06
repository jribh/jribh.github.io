// Light mode for the 3D scene (temporary switch, for review): a button at the top right turns the scene from its
// dark, red-lit room to a light one, after the light-mode render of the head (src/assets/head-light: the same
// head baked in a pale room, a peach light behind it). main.js reads the theme's progress each frame and blends
// the scene by it; the nav and the side strips follow through the html class `theme-light` (styles.css).
//
// The change runs over a second and a half, eased, and in parts, the room leading both ways: turning light, the
// light comes up in the room and then reaches the sculpture; turning dark, the room goes first and the head, lit a
// moment longer, follows. Clicking again mid-way turns it back from where it is.

const PART_S = 1.15; // seconds for each part (the room, the head)
const LAG_S = 0.35;  // the head follows the room by this much
const DURATION = PART_S + LAG_S; // end to end

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/**
 * @param {object} o
 * @param {() => Promise<void>} o.prepare  loads what light mode needs (main.js: the head's light textures), once
 * @param {boolean} [o.reducedMotion]      the change is a quick fade rather than a sweep
 */
export function createSceneTheme({ prepare, reducedMotion = false }) {
  let target = 0, ready = null, pending = false;
  // Each part's own progress, 0..1, moving toward the target after its lag; eased on the way out. A click mid-way
  // turns each back from where it is.
  const room = { x: 0, wait: 0 }, head = { x: 0, wait: 0 };
  const root = document.documentElement;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-switch';
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = '<span class="theme-switch__icon" aria-hidden="true"></span><span class="theme-switch__label">Light</span>';
  const label = button.querySelector('.theme-switch__label');

  let animTimer = 0;
  function want(light) {
    if (target !== (light ? 1 : 0)) {
      // The page's own pieces (nav, strips) change over the same time as the scene (styles.css, .theme-anim).
      root.classList.add('theme-anim');
      clearTimeout(animTimer);
      animTimer = setTimeout(() => root.classList.remove('theme-anim'), DURATION * 1000 + 150);
    }
    if (target !== (light ? 1 : 0)) { room.wait = 0; head.wait = LAG_S; }
    target = light ? 1 : 0;
    button.setAttribute('aria-pressed', String(light));
    label.textContent = light ? 'Dark' : 'Light';
    button.setAttribute('aria-label', light ? 'Switch the scene to dark mode' : 'Switch the scene to light mode');
    root.classList.toggle('theme-light', light);
  }

  button.addEventListener('click', () => {
    const light = target < 0.5;
    if (light && !ready) {
      // First time: the light textures load before the change starts.
      if (pending) return;
      pending = true;
      button.classList.add('is-loading');
      ready = prepare().then(() => { want(true); return true; }, (e) => {
        console.warn('Light mode: the head\'s light textures did not load', e);
        ready = null; // the next click tries again
      }).finally(() => {
        pending = false;
        button.classList.remove('is-loading');
      });
      return;
    }
    want(light);
  });
  want(false);

  /** Shows the switch (main.js, once the intro is done). */
  function show() {
    if (!button.isConnected) document.body.appendChild(button);
    requestAnimationFrame(() => button.classList.add('is-shown'));
  }

  /** Per frame: advances the change. Returns its parts, 0 dark .. 1 light. */
  function step(dt) {
    dt = Math.max(0, Math.min(dt, 0.1));
    for (const c of [room, head]) {
      let t = dt;
      if (c.wait > 0 && !reducedMotion) { const w = Math.min(c.wait, t); c.wait -= w; t -= w; }
      const d = (reducedMotion ? 4 / DURATION : 1 / PART_S) * t;
      c.x = target > c.x ? Math.min(target, c.x + d) : Math.max(target, c.x - d);
    }
    // room: the background, the grade, the type in the scene; head: the head's materials and its eyes.
    if (reducedMotion) return { room: room.x, head: room.x };
    return { room: ease(room.x), head: ease(head.x) };
  }

  return { show, step, get light() { return target > 0.5; } };
}
