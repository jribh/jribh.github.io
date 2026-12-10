// Light mode for the 3D scene (temporary switch, for review): an icon button at the top right turns the scene from
// its dark, red-lit room to a light one, where the head is its light theme as baked in Blender (src/assets/head-themes,
// made by npm run head:build). main.js reads the theme's progress each frame and blends the scene by it; the page
// (nav, strips, copy) follows through the html class `theme-light` (styles.css).
//
// Everything changes together: the room, the head and the page share one progress, over DURATION, eased in and out
// (styles.css's .theme-anim uses the same time and curve). Clicking again mid-way turns it back from where it is.
// The head's light textures load on first use: as the pointer comes over the switch (or it takes focus, or is
// pressed), so by the click they are usually there and nothing waits.

const DURATION = 0.8;  // seconds, end to end (styles.css: --theme-dur)

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Filled glyphs, drawn at the social icons' weight (24 × 24, currentColor).
const SUN = '<svg class="theme-switch__glyph theme-switch__glyph--sun" viewBox="0 0 24 24" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="5"/>' +
  '<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' +
  '<path d="M12 1.6v2.2M12 20.2v2.2M1.6 12h2.2M20.2 12h2.2M4.65 4.65l1.55 1.55M17.8 17.8l1.55 1.55M4.65 19.35l1.55-1.55M17.8 6.2l1.55-1.55"/></g></svg>';
const MOON = '<svg class="theme-switch__glyph theme-switch__glyph--moon" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path d="M21.2 14.9A9.6 9.6 0 0 1 9.1 2.8a.6.6 0 0 0-.8-.7A10.4 10.4 0 1 0 21.9 15.7a.6.6 0 0 0-.7-.8Z"/></svg>';

/**
 * @param {object} o
 * @param {() => Promise<void>} o.prepare  loads what light mode needs (main.js: the head's light textures), once
 * @param {boolean} [o.reducedMotion]      the change is a quick fade rather than a sweep
 */
export function createSceneTheme({ prepare, reducedMotion = false }) {
  let target = 0, ready = null, x = 0, wantLight = false;
  let spread = -1, back = false; // how the room's new colour moves (step); back: undoing the page's reversal
  const root = document.documentElement;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-switch';
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = SUN + MOON;

  /** Starts loading light mode's textures (once; a failure lets the next attempt try again). */
  function load() {
    if (!ready) {
      ready = prepare().then(() => true, (e) => {
        console.warn('Light mode: the head\'s light textures did not load', e);
        ready = null;
        return false;
      });
    }
    return ready;
  }

  let animTimer = 0;
  function want(light) {
    if (target !== (light ? 1 : 0)) {
      // The page's own pieces (nav, strips, copy) change over the same time as the scene (styles.css, .theme-anim).
      root.classList.add('theme-anim');
      clearTimeout(animTimer);
      animTimer = setTimeout(() => root.classList.remove('theme-anim'), DURATION * 1000 + 150);
      spread = (light ? 1 : -1) * (back ? -1 : 1);
    }
    target = light ? 1 : 0;
    button.setAttribute('aria-pressed', String(light));
    button.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
    button.title = light ? 'Dark mode' : 'Light mode';
    root.classList.toggle('theme-light', light);
  }

  // Load ahead of the click: hover, focus, or the press itself (touch has no hover).
  for (const ev of ['pointerenter', 'focus', 'pointerdown']) button.addEventListener(ev, load, { passive: true });

  // What the visitor chose (the button) and the page's own reversal (setFlip: near the end of Contact the mode
  // turns the other way, and back when scrolling up). What shows is the two combined.
  let base = false, flip = false;
  function apply() {
    const light = base !== flip;
    if (!light) { wantLight = false; button.classList.remove('is-loading'); want(false); return; }
    // Light needs its textures: if they are still on the way, everything (room, head, page) waits for them and
    // then starts at once, unless the wish has changed meanwhile.
    wantLight = true;
    button.classList.add('is-loading');
    load().then((ok) => {
      button.classList.remove('is-loading');
      if (ok && wantLight) want(true);
    });
  }
  button.addEventListener('click', () => { base = !base; back = false; apply(); });
  want(false);

  /** Shows the switch (main.js, once the intro is done). */
  function show() {
    if (!button.isConnected) {
      document.body.appendChild(button);
      window.__refreshCursorTargets?.(button.parentNode); // the cursor's magnetic hover, as on the social icons
    }
    requestAnimationFrame(() => button.classList.add('is-shown'));
  }

  /** Per frame: advances the change. Returns its parts, 0 dark .. 1 light (one progress for both). */
  function step(dt) {
    dt = Math.max(0, Math.min(dt, 0.1));
    const d = (reducedMotion ? 4 : 1) / DURATION * dt;
    x = target > x ? Math.min(target, x + d) : Math.max(target, x - d);
    // room: the background, the grade, the type in the scene; head: the head's materials and its eyes.
    const k = reducedMotion ? x : ease(x);
    // spread: how the room's colour moves from the bottom centre (main.js's background, uLightTo): +1 light is
    // inside the front, -1 light is outside it. The new colour spreads outward; scrolling back up from the footer
    // plays that backwards, the footer's colour drawing back down to where it came from.
    return { room: k, head: k, spread };
  }

  /** The page reverses the visitor's choice (true) or leaves it (false). */
  function setFlip(f) { if (f !== flip) { flip = f; back = !f; apply(); } }

  return { show, step, setFlip, warm: load, get light() { return target > 0.5; } };
}
