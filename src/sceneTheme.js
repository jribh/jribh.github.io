// The scene's modes: dark (the site's own: the red-lit room) and light. Over either, the scroll brings section 2's red room,
// called iridescent here after the look it replaced (iridescence.js).
//
// Section 2 brings the iridescent light with the scroll and section 3 takes it away again (main.js, updateIridZone),
// over whichever of dark and light the page is in; at Contact the page's other mode comes up with the scroll (dawn.js):
// light over dark, dark over light. Besides that there is a switch at the top right (temporary, for review): one button,
// whose glyph is the mode it goes to, the other one than is on screen (on section 2, than the one under its light). Resting
// the pointer on it for a moment switches (no click needed; a click or a tap does it at once), and the glyph changes only
// as the pointer leaves it, so staying on it doesn't switch back and forth:
// - it changes the page's mode. On section 2, where the light is, it also holds the light off, until the page leaves that
//   section;
// - at Contact, what the scroll has brought sinks back off the screen, until the page leaves there, and shows the mode
//   picked.
//
// main.js reads the state each frame (step):
// - light: 0 dark .. 1 light. The room spreads from the bottom centre (spread), the head and the page cross-fade over
//   DURATION; the page follows through the html class `theme-light` (styles.css), which steps aside where the
//   iridescent light is (its room is deep enough for the page's white type). On the red the pieces that are
//   red themselves, or a faint grey, turn white (class `scene-red`).
// - from, to, turn: whether the switch lets the iridescent light be, before and after a change of it, and that change's
//   progress: it spreads from the bottom centre over IRID_DURATION. Each is [everywhere (nothing asks for that now), where
//   the scroll has it].
// - held: how far the light is held off (0..1).
// - dawn: the mode that comes up at Contact: over (1 light, 0 dark), front (its edge, in screens from the bottom), on
//   (0 none of it on screen, 1 part, 2 all).
// The page's own pieces take light mode's ink where they are (PARTS): its foot (the nav, and Contact's copy, which comes up
// just behind the edge), the corners beside it, its middle, the strip's name and its top each have a class (styles.css:
// theme-light-foot, -corners, theme-light, -label, -top). They change together but for an edge passing between them:
// Contact's, or the sun's, which is round, so the corners have the pale room behind them while the nav still has the sun.
// The switch, and the shape the cursor takes over what it hovers, go by what is behind them each frame (paleAt):
// the room changes from the bottom centre outward (at Contact from the top down), so the top right corner turns late or
// early, and on a fade of their own they were ink on the dark, or white on the pale, until it had.
// Light mode's share only changes where it shows: under an iridescent screen it is set at once to where it goes.
// No change waits for a download. Light mode's head has maps of its own (themeMaps.js), nearly always there long before; where
// they aren't yet, the room and the page change all the same, the head stays as it is lit, and follows in DURATION once they
// have come (head).

import { DAWN, dawnCover } from './dawn.js';
import { veilDarkAt } from './backgroundVeil.js';

const DURATION = 0.8;       // seconds, end to end (styles.css: --theme-dur)
const IRID_DURATION = 1.5;  // the iridescent light's sweep, when the switch asks for it
const HOVER_DWELL = 140;    // ms the pointer rests on the switch before it does (passing over it doesn't)

const other = (mode) => (mode === 'dark' ? 'light' : 'dark');
const PASS_DURATION = 0.4;  // the page's pieces, as an edge the scroll moves passes them
// What the switch can say of the iridescent light: it is where the scroll has it, or held off.
const SCROLL = [0, 1], NONE = [0, 0];
// The page's pieces: their class, how high on the screen they are (0 bottom .. 1 top), and how far to the sides (0 the
// middle .. 1 the screen's edge).
const PARTS = [
  { name: 'theme-light-foot', h: 0.07, x: 0 },        // the nav
  { name: 'theme-light-corners', h: 0.07, x: 0.84 },  // the music button, the social icons
  { name: 'theme-light', h: 0.5, x: 0.95 },           // the strips
  { name: 'theme-light-label', h: 0.8, x: 0.95 },     // the name along the left strip
  { name: 'theme-light-top', h: 0.93, x: 0.85 },      // the fps readout
];
const FOLLOW = 0.12; // s: the least the switch and the cursor's shape take from white to ink (the edges of the sun and the cards are hard)

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// How far a change that spreads from the bottom centre has come (p, 0..1) at a point of the page, as the room is drawn:
// soft is its front's softness (0.22 light mode's, main.js uLightTo; 0.2 the iridescent light's, iridescence.js).
const spreadAt = (p, soft, h, x, half) => {
  const front = p * (1 + 2 * soft) - soft;
  return 1 - smooth(front - soft, front + soft, Math.hypot(x * half, h) / Math.hypot(half, 1));
};
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Glyphs at the social icons' weight (24 x 24, currentColor).
const MOON = '<svg class="theme-switch__glyph theme-switch__glyph--dark" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path d="M21.2 14.9A9.6 9.6 0 0 1 9.1 2.8a.6.6 0 0 0-.8-.7A10.4 10.4 0 1 0 21.9 15.7a.6.6 0 0 0-.7-.8Z"/></svg>';
const SUN = '<svg class="theme-switch__glyph theme-switch__glyph--light" viewBox="0 0 24 24" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="5"/>' +
  '<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' +
  '<path d="M12 1.6v2.2M12 20.2v2.2M1.6 12h2.2M20.2 12h2.2M4.65 4.65l1.55 1.55M17.8 17.8l1.55 1.55M4.65 19.35l1.55-1.55M17.8 6.2l1.55-1.55"/></g></svg>';

/**
 * @param {object} o
 * @param {{ ready: boolean, awaited?: boolean, load?: () => Promise<boolean> }} [o.head]  light mode's maps for the head
 *   (themeMaps.js): whether they are there, whether someone is waiting for them, and the asking (footage needs none)
 * @param {(x: number, y: number) => boolean} [o.cardAt]  whether one of Work's cards, all of them dark, is at a point of the screen (px)
 * @param {() => boolean} [o.copyShown]  whether any of the copy that turns to ink (About's, Contact's) is on the screen
 * @param {boolean} [o.reducedMotion]  the changes are quick fades rather than sweeps
 */
export function createSceneTheme({ head = { ready: true }, cardAt = () => false, copyShown = () => false, reducedMotion = false }) {
  const root = document.documentElement;
  // Light mode's progress (linear; step eases it) and target.
  let xL = 0, tL = 0;
  let spread = -1; // how light mode's room colour moves (step)
  // Contact's other mode (dawn.js): which it is (1 light), where its edge is, and how far the switch has sent it back down.
  let over = 1, front = -10, sunk = 0, held = false;
  let xH = 0; // how far the head has followed into the light, where its maps came after it (linear)
  // The iridescent light: held off until what it needs is ready (main.js, under the loading screen).
  let from = NONE, to = NONE, turn = 1, dir = 1, next = null, isReady = false;
  let zone = { none: true, full: false, share: 0, covers: () => false }; // the scroll's light this frame (main.js updateIridZone)
  let shown = 'dark';             // the mode picked (or on its way)

  const wrap = document.createElement('div');
  wrap.className = 'theme-switch';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-switch__button';
  button.innerHTML = MOON + SUN;
  wrap.appendChild(button);

  // The head's maps, wanted now. The switch breathes while someone who picked light waits for them.
  const fetchHead = (mode) => { if (mode === 'light' && !head.ready) head.load(); };
  let waits = false;
  function showWait() {
    const w = shown === 'light' && !head.ready && head.awaited;
    if (w !== waits) { waits = w; button.classList.toggle('is-loading', w); }
  }

  // ---- what is on screen
  // Whether the iridescent light is behind a point of the page (h, x: as in PARTS), as things stand.
  const iridNow = () => (turn < 1 && dir > 0 && next ? next : turn < 1 && dir < 0 ? from : to);
  const iridAt = (h, x) => iridNow() === SCROLL && zone.covers(h, x);
  // ... and whether it has every bit of the screen (then light mode's share can change unseen).
  const covered = () => turn >= 1 && to === SCROLL && zone.full;
  // The mode, Contact's other one counted once it has most of the screen. (Sent back down by the switch, it is as good as
  // gone: the page turns with the first of it.)
  const onScreen = () => (!held && dawnCover(front, 0.5) > 0.5 ? (over ? 'light' : 'dark') : shown);
  // Whether it is light at a point of the page. Contact's edge is ember in its middle, where white type still reads better
  // than ink: light once it is past that.
  const lightAt = (h, x) => (!held && dawnCover(front, h) > (over ? 0.7 : 0.3) ? over === 1 : shown === 'light' && !iridAt(h, x));

  // The page's own pieces (nav, strips, copy) follow light mode over the same time (styles.css, .theme-anim).
  let animTimer = 0, animFor = 0;
  function animatePage(seconds) {
    if (seconds !== animFor) { animFor = seconds; root.style.setProperty('--theme-dur', seconds + 's'); }
    root.classList.add('theme-anim');
    root.classList.toggle('theme-anim-copy', copyShown()); // (off the screen it just turns: fading it restyled 480 elements a frame)
    clearTimeout(animTimer);
    animTimer = setTimeout(() => root.classList.remove('theme-anim', 'theme-anim-copy'), seconds * 1000 + 150);
  }

  // The page's class and the switch's glyph, when what is on screen changes. Project pages stay dark, so light mode's
  // class steps aside while one is open over the home page (its rail, cursor and buttons would otherwise take light
  // mode's ink on the dark page). projectRouter.js toggles the overlay once the flight covers the screen, so the change doesn't show.
  let overlayOpen = false, onRed = false;
  const parts = PARTS.map((p) => ({ ...p, light: false }));
  function showPage() {
    // An edge passing them on the scroll (Contact's, or the sun's), rather than the switch's own change.
    const passed = !held && sunk === 0 && (front > DAWN.low || (turn >= 1 && xL === tL));
    for (const p of parts) {
      const light = !overlayOpen && lightAt(p.h, p.x);
      if (light === p.light) continue;
      p.light = light;
      if (!overlayOpen) animatePage(passed ? PASS_DURATION : DURATION);
      root.classList.toggle(p.name, light);
    }
    // On the red, the page's pieces that are red themselves, or a faint grey, turn white (styles.css, scene-red).
    const red = !overlayOpen && iridAt(0.5, 0.95) && dawnCover(front, 0.5) < 0.5;
    if (red !== onRed) { onRed = red; root.classList.toggle('scene-red', red); }
    showOffer();
  }
  window.addEventListener('portfolio:project-overlay', (e) => { overlayOpen = !!e.detail?.open; unrest(); showPage(); stepInks(0); }); // (the scene may be at rest from here)

  /** Changes what the switch says of the iridescent light (SCROLL or NONE). */
  function turnTo(p) {
    if (turn >= 1) {
      if (p === to || zone.none) { from = to = p; return; } // (with the scroll's light off the screen, both look the same)
      from = to; to = p; turn = 0; dir = 1;
    } else if (p === to) { dir = 1; next = null; }
    else if (p === from) { dir = -1; next = null; } // back the way it came
    else next = p; // once this one is through (quickly)
  }

  /** Shows a mode. */
  function go(mode) {
    const toLight = mode === 'light' ? 1 : 0;
    const unseen = front >= DAWN.high; // Contact's mode has the whole screen: what is under it changes at once
    if (covered() || unseen) xL = toLight;
    else if (toLight !== tL) spread = toLight ? 1 : -1;
    tL = toLight;
    turnTo(!isReady || zone.share > 0.5 ? NONE : SCROLL);
    if (unseen) { turn = 1; dir = 1; next = null; from = to; }
    shown = mode;
    showPage();
  }

  // What the visitor chose. At Contact it is what they want to see there: what the scroll brought goes back down.
  let base = 'dark';
  function choose(mode) {
    if (mode === onScreen()) return;
    if (front > DAWN.low) held = true;
    base = mode;
    fetchHead(mode);
    go(mode);
  }

  // The switch goes to the mode its glyph shows (offer): the other one than there is, or is on its way. While the pointer
  // rests on it the glyph stays, though the mode has changed.
  let offer = '', resting = false, dwell = 0;
  const otherMode = () => other(onScreen());
  function showOffer(now = !resting) {
    const mode = otherMode();
    if (!now || mode === offer) return;
    offer = mode;
    button.dataset.mode = mode;
    button.setAttribute('aria-label', `Switch to ${mode} mode`);
  }
  function unrest() { clearTimeout(dwell); resting = false; }
  // (On the pointer's first move over it, not as it enters: a page that changes under a pointer at rest, as when the switch
  // comes up after the intro, makes it enter without anyone having moved it.)
  button.addEventListener('pointermove', (e) => {
    if (resting || (e.pointerType !== 'mouse' && e.pointerType !== 'pen')) return; // touch: the tap (click) switches
    resting = true;
    fetchHead(offer);
    dwell = setTimeout(() => choose(offer), HOVER_DWELL);
  }, { passive: true });
  button.addEventListener('pointerleave', () => { unrest(); showOffer(); }, { passive: true });
  button.addEventListener('focus', () => fetchHead(offer), { passive: true });
  button.addEventListener('click', (e) => {
    clearTimeout(dwell);
    // A mouse's click means what its hover did, or was about to do, not the way back. (Keys have no hover: they toggle.)
    const key = e.detail === 0;
    choose(key ? otherMode() : offer);
    if (key) showOffer(true);
  });
  showPage();

  /** Shows the switch (main.js, once the intro is done). */
  function show() {
    if (!wrap.isConnected) {
      document.body.appendChild(wrap);
      window.__refreshCursorTargets?.(wrap); // the cursor's magnetic hover, as on the social icons
      placeSwitch();
      window.addEventListener('resize', placeSwitch);
    }
    requestAnimationFrame(() => wrap.classList.add('is-shown'));
  }

  // Contact's other mode, this frame. raw: where the scroll has its edge (dawn.js dawnFront).
  const dawn = { over, front, on: 0 };
  let near = false;
  function stepDawn(dt, raw) {
    const n = !!over && raw > DAWN.low - DAWN.warm;
    if (n && !near) fetchHead('light'); // (once as the page comes near)
    near = n;
    if (raw <= DAWN.low) { // off the screen: it will bring the other of whatever is picked by then
      over = base === 'light' ? 0 : 1;
      held = false;
    }
    const down = held ? 1 : 0;
    if (raw <= DAWN.low) sunk = down;
    else sunk = down > sunk ? Math.min(1, sunk + dt / DURATION) : Math.max(0, sunk - dt / DURATION);
    front = raw <= DAWN.low ? raw : raw - ease(sunk) * (Math.min(raw, DAWN.high) - DAWN.low) - (sunk > 0 ? Math.max(0, raw - DAWN.high) : 0);
    dawn.over = over; dawn.front = front;
    dawn.on = front < DAWN.low + 1e-3 ? 0 : front > DAWN.high - 1e-3 ? 2 : 1;
  }

  // How pale it is, this frame, at a point of the page (h, x: as in PARTS): the room, as main.js's background draws it, and
  // Work's veil over it, which fades as a whole (styles.css, .theme-anim).
  function paleAt({ h, x }) {
    if (overlayOpen) return 0; // (a project page is dark)
    const half = 0.5 * window.innerWidth / Math.max(1, window.innerHeight);
    const l = state.light;
    let pale = l <= 0 || l >= 1 ? l : spread > 0 ? spreadAt(l, 0.22, h, x, half) : 1 - spreadAt(1 - l, 0.22, h, x, half);
    if (zone.covers(h, x)) {
      const t = turn < 1 ? spreadAt(state.turn, 0.2, h, x, half) : 1;
      pale *= 1 - (from[1] + (to[1] - from[1]) * t);
    }
    const veil = veilDarkAt(100 * (1 - h));
    pale += (ease(xL) - pale) * veil;
    // White reads better than ink until it is well past the middle, more so on the ember of Contact's edge.
    const d = veil < 1 ? dawnCover(front, h) : 0;
    return d > 0 && d < 1 ? smooth(0.55, 0.85, pale + (over - pale) * d) : smooth(0.4, 0.7, d < 1 ? pale : over);
  }
  // White (0) to ink (1): the switch's (styles.css: --theme-ink), and the cursor's shape where the pointer is (--cursor-ink).
  const at = { h: 0.95, x: 0.87, px: 0, py: 0 }; // the switch's middle
  function placeSwitch() {
    const r = wrap.getBoundingClientRect();
    if (!(r.width > 0)) return;
    at.px = r.left + r.width / 2; at.py = r.top + r.height / 2;
    at.h = 1 - at.py / window.innerHeight; at.x = Math.abs(2 * at.px / window.innerWidth - 1);
  }
  const cursor = document.querySelector('.custom-cursor');
  const pointer = { h: 0.5, x: 0 };
  if (cursor) {
    window.addEventListener('pointermove', (e) => {
      pointer.h = 1 - e.clientY / window.innerHeight; pointer.x = Math.abs(2 * e.clientX / window.innerWidth - 1);
    }, { passive: true });
  }
  const inks = { icon: { el: wrap, name: '--theme-ink', v: 0, set: 0 }, shape: { el: cursor, name: '--cursor-ink', v: 0, set: 0 } };
  function follow(k, to, dt) {
    if (!k.el) return;
    const most = overlayOpen ? 1 : dt / FOLLOW;
    k.v += Math.max(-most, Math.min(most, to - k.v));
    const v = Math.round(k.v * 100) / 100;
    if (v !== k.set) { k.set = v; k.el.style.setProperty(k.name, v); }
  }
  function stepInks(dt) {
    let icon = paleAt(at);
    if (icon > 0 && cardAt(at.px, at.py)) icon = 0;
    follow(inks.icon, icon, dt);
    follow(inks.shape, resting ? icon : paleAt(pointer), dt); // (on the switch, its very own)
  }

  const state = { light: 0, head: 1, spread, from, to, turn: 1, held: 1, dawn };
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
    // A hold ends as the light leaves the screen.
    if (isReady && to === NONE && turn >= 1 && zone.none) from = to = SCROLL;
    const dL = k / DURATION * dt;
    xL = tL > xL ? Math.min(tL, xL + dL) : Math.max(tL, xL - dL);
    xH = !head.ready ? 0 : (xL > 0 && !covered()) || (dawn.on && over) ? Math.min(1, xH + dL) : 1; // (at once where it doesn't show)
    showPage();
    showWait();
    const e = reducedMotion ? (x) => x : ease;
    const t = e(turn);
    state.light = e(xL); state.head = e(xH);
    // spread: how light mode's room colour moves from the bottom centre (main.js's background, uLightTo): +1 light is
    // inside the front, -1 light is outside it: the new colour spreads outward.
    state.spread = spread;
    state.from = from; state.to = to; state.turn = t;
    state.held = (from === NONE ? 1 - t : 0) + (to === NONE ? t : 0);
    stepInks(dt);
    return state;
  }

  /** Per frame while the scene is at rest, out of sight behind Work's veil or a project page: light mode's change goes on
   *  (the veil and the page's pieces show it), and the switch and the cursor's shape with it. */
  function rest(dt) {
    dt = Math.max(0, Math.min(dt, 0.1));
    const dL = (reducedMotion ? 4 : 1) / DURATION * dt;
    xL = tL > xL ? Math.min(tL, xL + dL) : Math.max(tL, xL - dL);
    if (head.ready) xH = 1;
    showWait();
    stepInks(dt);
  }

  return {
    show, step, rest,
    /** What the iridescent light needs is there (main.js): from here on the scroll brings it. */
    ready() { if (!isReady) { isReady = true; if (to === NONE) turnTo(SCROLL); } },
    /** The mode on screen: dark or light. */
    get mode() { return onScreen(); },
  };
}
