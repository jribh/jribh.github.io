// The scene's modes: dark (the site's own: the red-lit room), light, and section 2's red room, called iridescent here after
// the look it replaced (iridescence.js).
//
// Section 2 brings the iridescent light with the scroll and section 3 takes it away again (main.js, updateIridZone),
// over whichever of dark and light the page is in; at Contact the page's other mode comes up with the scroll (dawn.js):
// light over dark and iridescent, dark over light. Besides that there is a switch at the top right (temporary, for
// review): three glyphs; resting the pointer on one for a moment picks it (no click needed; a click or a tap does it
// at once):
// - iridescent has the light everywhere;
// - dark or light changes the page's mode. On section 2, where the light is, it also holds the light off, until the
//   page leaves that section;
// - at Contact, what the scroll has brought sinks back off the screen, until the page leaves there, and shows the mode
//   picked.
// The glyph shown as picked is always what is on screen.
//
// main.js reads the state each frame (step):
// - light: 0 dark .. 1 light. The room spreads from the bottom centre (spread), the head and the page cross-fade over
//   DURATION; the page follows through the html class `theme-light` (styles.css), which steps aside while the
//   iridescent light has the screen (its room is deep enough for the page's white type). On the red the pieces that are
//   red themselves, or a faint grey, turn white (class `scene-red`).
// - from, to, turn: what the switch says of the iridescent light, before and after a change of it, and that change's
//   progress: it spreads from the bottom centre over IRID_DURATION. Each is [everywhere, where the scroll has it].
// - held: how far the light is held off (0..1).
// - dawn: the mode that comes up at Contact: over (1 light, 0 dark), front (its edge, in screens from the bottom), on
//   (0 none of it on screen, 1 part, 2 all).
// The page's own pieces take light mode's ink where they are: its foot (the nav, and Contact's copy, which comes up just
// behind the edge), its middle and its top each have a class (styles.css: theme-light-foot, theme-light,
// theme-light-top). But for Contact's edge between them they change together.
// Light mode's share only changes where it shows: under an iridescent screen it is set at once to where it goes.

import { DAWN, dawnCover } from './dawn.js';

const DURATION = 0.8;       // seconds, end to end (styles.css: --theme-dur)
const IRID_DURATION = 1.5;  // the iridescent light's sweep, when the switch asks for it
const HOVER_DWELL = 140;    // ms the pointer rests on a glyph before it switches (passing over one doesn't)

export const MODES = ['dark', 'iridescent', 'light'];
const LABEL = { dark: 'Dark', iridescent: 'Iridescent', light: 'Light' };
const PASS_DURATION = 0.4;  // the page's pieces, as Contact's light passes them
// What the switch can say of the iridescent light.
const SCROLL = [0, 1], ALL = [1, 0], NONE = [0, 0];

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Glyphs at the social icons' weight (24 x 24, currentColor). Iridescent: a four-pointed glint.
const MOON = '<svg class="theme-switch__glyph" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path d="M21.2 14.9A9.6 9.6 0 0 1 9.1 2.8a.6.6 0 0 0-.8-.7A10.4 10.4 0 1 0 21.9 15.7a.6.6 0 0 0-.7-.8Z"/></svg>';
const GLINT = '<svg class="theme-switch__glyph" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path d="M12 1.2c.5 4.9 1.6 7.6 3.3 8.9 1.6 1.3 3.9 1.7 7.5 1.9-3.6.2-5.9.6-7.5 1.9-1.7 1.3-2.8 4-3.3 8.9-.5-4.9-1.6-7.6-3.3-8.9C7.1 12.6 4.8 12.2 1.2 12c3.6-.2 5.9-.6 7.5-1.9 1.7-1.3 2.8-4 3.3-8.9Z"/>' +
  '<circle cx="19.2" cy="4.6" r="1.5"/></svg>';
const SUN = '<svg class="theme-switch__glyph" viewBox="0 0 24 24" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="5"/>' +
  '<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' +
  '<path d="M12 1.6v2.2M12 20.2v2.2M1.6 12h2.2M20.2 12h2.2M4.65 4.65l1.55 1.55M17.8 17.8l1.55 1.55M4.65 19.35l1.55-1.55M17.8 6.2l1.55-1.55"/></g></svg>';
const GLYPH = { dark: MOON, iridescent: GLINT, light: SUN };

/**
 * @param {object} o
 * @param {{ light?: () => Promise<void> }} o.prepare  loads what a mode needs (main.js: light mode's baked textures), once
 * @param {boolean} [o.reducedMotion]  the changes are quick fades rather than sweeps
 */
export function createSceneTheme({ prepare = {}, reducedMotion = false }) {
  const root = document.documentElement;
  // Light mode's progress (linear; step eases it) and target.
  let xL = 0, tL = 0;
  let spread = -1; // how light mode's room colour moves (step)
  // Contact's other mode (dawn.js): which it is (1 light), where its edge is, and how far it has been sent back down (by
  // the switch, or while its textures load).
  let over = 1, front = -10, sunk = 0, held = false, lightReady = false;
  // The iridescent light: held off until what it needs is ready (main.js, under the loading screen).
  let from = NONE, to = NONE, turn = 1, dir = 1, next = null, isReady = false;
  let zone = { none: true, full: false, share: 0 }; // the scroll's light this frame (main.js updateIridZone)
  let shown = 'dark';             // the mode picked (or on its way)
  let wanted = 'dark';            // the mode asked for, maybe still loading

  const wrap = document.createElement('div');
  wrap.className = 'theme-switch';
  wrap.setAttribute('role', 'radiogroup');
  wrap.setAttribute('aria-label', 'Scene mode');
  const buttons = {};
  for (const mode of MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'theme-switch__option theme-switch__option--' + mode;
    b.dataset.mode = mode;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', LABEL[mode]);
    b.title = LABEL[mode];
    b.innerHTML = GLYPH[mode];
    wrap.appendChild(b);
    buttons[mode] = b;
  }

  // Loading, once per mode (a failure lets the next attempt try again). Dark and iridescent need nothing.
  const ready = {};
  function load(mode) {
    if (!prepare[mode]) return Promise.resolve(true);
    if (!ready[mode]) {
      ready[mode] = prepare[mode]().then(() => { if (mode === 'light') lightReady = true; return true; }, (e) => {
        console.warn(`${LABEL[mode]} mode: its textures did not load`, e);
        ready[mode] = null;
        return false;
      });
    }
    return ready[mode];
  }

  // ---- what is on screen
  // Whether the iridescent light has (most of) the screen, as things stand.
  const iridNow = () => (turn < 1 && dir > 0 && next ? next : turn < 1 && dir < 0 ? from : to);
  const isIrid = () => { const p = iridNow(); return p[0] + p[1] * (zone.share > 0.5 ? 1 : 0) > 0.5; };
  // ... and whether it has every bit of it (then light mode's share can change unseen).
  const covered = () => turn >= 1 && (to === ALL || (to === SCROLL && zone.full));
  // ... Contact's other mode aside:
  const under = () => (isIrid() ? 'iridescent' : shown === 'iridescent' ? 'dark' : shown);
  const onScreen = () => (!held && dawnCover(front, 0.5) > 0.5 ? (over ? 'light' : 'dark') : under());
  // (Sent back down by the switch, it is as good as gone: the page turns with the first of it.)
  // Whether it is light at a height of the screen (0 bottom .. 1 top). The edge is ember in its middle, where white
  // type still reads better than ink: light once it is past that.
  const lightAt = (h) => (!held && dawnCover(front, h) > (over ? 0.7 : 0.3) ? over === 1 : under() === 'light');

  // The page's own pieces (nav, strips, copy) follow light mode over the same time (styles.css, .theme-anim).
  let animTimer = 0, animFor = 0;
  function animatePage(seconds) {
    if (seconds !== animFor) { animFor = seconds; root.style.setProperty('--theme-dur', seconds + 's'); }
    root.classList.add('theme-anim');
    clearTimeout(animTimer);
    animTimer = setTimeout(() => root.classList.remove('theme-anim'), seconds * 1000 + 150);
  }

  // The page's class and the switch's mark, when what is on screen changes. Project pages stay dark, so light mode's
  // class steps aside while one is open over the home page (its rail, cursor and buttons would otherwise take light
  // mode's ink on the dark page). projectRouter.js toggles the overlay under the blinds, so the change doesn't show.
  let overlayOpen = false, marked = '', onRed = false;
  const parts = [['theme-light-foot', 0.07], ['theme-light', 0.5], ['theme-light-top', 0.93]].map(([name, at]) => ({ name, at, light: false }));
  function showPage() {
    const mode = onScreen();
    for (const p of parts) {
      const light = !overlayOpen && lightAt(p.at);
      if (light === p.light) continue;
      p.light = light;
      if (!overlayOpen) animatePage(front > DAWN.low && sunk === 0 ? PASS_DURATION : DURATION);
      root.classList.toggle(p.name, light);
    }
    // On the red, the page's pieces that are red themselves, or a faint grey, turn white (styles.css, scene-red).
    const p = iridNow(), red = !overlayOpen && p[0] + p[1] * (zone.wide ? 1 : 0) > 0.5 && dawnCover(front, 0.5) < 0.5;
    if (red !== onRed) { onRed = red; root.classList.toggle('scene-red', red); }
    if (mode !== marked) {
      marked = mode;
      for (const m of MODES) {
        buttons[m].setAttribute('aria-checked', String(m === mode));
        buttons[m].classList.toggle('is-active', m === mode);
      }
      wrap.dataset.mode = mode;
    }
  }
  window.addEventListener('portfolio:project-overlay', (e) => { overlayOpen = !!e.detail?.open; showPage(); });

  /** Changes what the switch says of the iridescent light (SCROLL, ALL or NONE). */
  function turnTo(p) {
    if (turn >= 1) {
      // Where the scroll's light is off the screen, or has all of it, two of the three look the same.
      const at = (q) => q[0] + q[1] * (zone.full ? 1 : 0);
      if (p === to || ((zone.none || zone.full) && at(p) === at(to))) { from = to = p; return; }
      from = to; to = p; turn = 0; dir = 1;
    } else if (p === to) { dir = 1; next = null; }
    else if (p === from) { dir = -1; next = null; } // back the way it came
    else next = p; // once this one is through (quickly)
  }

  /** Shows a mode (its textures loaded). */
  function go(mode) {
    const toLight = mode === 'light' ? 1 : 0;
    const unseen = front >= DAWN.high; // Contact's mode has the whole screen: what is under it changes at once
    if (mode === 'iridescent') turnTo(ALL);
    else {
      if (covered() || unseen) xL = toLight;
      else if (toLight !== tL) spread = toLight ? 1 : -1;
      tL = toLight;
      turnTo(!isReady || zone.share > 0.5 ? NONE : SCROLL);
    }
    if (unseen) { turn = 1; dir = 1; next = null; from = to; }
    shown = mode;
    showPage();
  }

  /** Asks for a mode: shown once its textures are in, unless the wish has changed meanwhile. */
  function want(mode) {
    wanted = mode;
    for (const m of MODES) buttons[m].classList.toggle('is-loading', false);
    buttons[mode].classList.add('is-loading');
    load(mode).then((ok) => {
      buttons[mode].classList.remove('is-loading');
      if (ok && wanted === mode) go(mode);
    });
  }

  // What the visitor chose. At Contact it is what they want to see there: what the scroll brought goes back down.
  let base = 'dark';
  function choose(mode) {
    if (mode === onScreen() && wanted === shown) return; // it is what is there
    if (front > DAWN.low) held = true;
    base = mode;
    want(mode);
  }

  // Resting the pointer on a glyph chooses it; passing over doesn't. Coming over one also starts its loading.
  let dwell = 0;
  for (const mode of MODES) {
    const b = buttons[mode];
    b.addEventListener('pointerenter', (e) => {
      load(mode);
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return; // touch: the tap (click) chooses
      clearTimeout(dwell);
      dwell = setTimeout(() => choose(mode), HOVER_DWELL);
    }, { passive: true });
    b.addEventListener('pointerleave', () => clearTimeout(dwell), { passive: true });
    b.addEventListener('focus', () => load(mode), { passive: true });
    b.addEventListener('click', () => { clearTimeout(dwell); choose(mode); });
  }
  showPage();

  /** Shows the switch (main.js, once the intro is done). */
  function show() {
    if (!wrap.isConnected) {
      document.body.appendChild(wrap);
      window.__refreshCursorTargets?.(wrap); // the cursor's magnetic hover, as on the social icons
    }
    requestAnimationFrame(() => wrap.classList.add('is-shown'));
  }

  // Contact's other mode, this frame. raw: where the scroll has its edge (dawn.js dawnFront).
  const dawn = { over, front, on: 0 };
  function stepDawn(dt, raw) {
    if (raw > DAWN.low - DAWN.warm && over && !lightReady) load('light');
    if (raw <= DAWN.low) { // off the screen: it will bring the other of whatever is picked by then
      over = base === 'light' ? 0 : 1;
      held = false;
    }
    const down = held || (over && !lightReady) ? 1 : 0;
    if (raw <= DAWN.low) sunk = down;
    else sunk = down > sunk ? Math.min(1, sunk + dt / DURATION) : Math.max(0, sunk - dt / DURATION);
    front = raw <= DAWN.low ? raw : raw - ease(sunk) * (Math.min(raw, DAWN.high) - DAWN.low) - (sunk > 0 ? Math.max(0, raw - DAWN.high) : 0);
    dawn.over = over; dawn.front = front;
    dawn.on = front < DAWN.low + 1e-3 ? 0 : front > DAWN.high - 1e-3 ? 2 : 1;
  }

  const state = { light: 0, spread, from, to, turn: 1, held: 1, dawn };
  /** Per frame: advances the changes. scrollLight: where the scroll has the iridescent light (main.js updateIridZone);
   *  scrollDawn: ... and the edge of Contact's other mode (dawn.js dawnFront). */
  function step(dt, scrollLight, scrollDawn) {
    dt = Math.max(0, Math.min(dt, 0.1));
    zone = scrollLight;
    stepDawn(dt, scrollDawn);
    const k = reducedMotion ? 4 : 1;
    if (turn < 1) {
      turn += dir * (next ? 3 : 1) * k / IRID_DURATION * dt;
      if (turn >= 1) { turn = 1; from = to; } else if (turn <= 0) { to = from; turn = 1; }
      if (turn >= 1) { dir = 1; if (next) { const p = next; next = null; turnTo(p); } }
    }
    // A hold ends as the light leaves the screen; light mode's share goes, unseen, once the light is everywhere.
    if (isReady && to === NONE && turn >= 1 && zone.none) from = to = SCROLL;
    // (Under an iridescent page it is what Contact brings, so nothing dark shows between the two there.)
    if (to === ALL && turn >= 1) xL = tL = over && lightReady ? 1 : 0;
    const dL = k / DURATION * dt;
    xL = tL > xL ? Math.min(tL, xL + dL) : Math.max(tL, xL - dL);
    showPage();
    const e = reducedMotion ? (x) => x : ease;
    const t = e(turn);
    state.light = e(xL);
    // spread: how light mode's room colour moves from the bottom centre (main.js's background, uLightTo): +1 light is
    // inside the front, -1 light is outside it: the new colour spreads outward.
    state.spread = spread;
    state.from = from; state.to = to; state.turn = t;
    state.held = (from === NONE ? 1 - t : 0) + (to === NONE ? t : 0);
    return state;
  }

  return {
    show, step,
    /** What the iridescent light needs is there (main.js): from here on the scroll brings it. */
    ready() { if (!isReady) { isReady = true; if (to === NONE && shown !== 'iridescent') turnTo(SCROLL); } },
    /** What is on screen: dark, light or iridescent. */
    get mode() { return onScreen(); },
  };
}
