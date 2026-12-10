// Touch devices: the colours the scene fades into at the top and bottom edges of the screen (.screen-edge__tint in
// styles.css), which Safari carries on under its status bar and toolbar.
//
// Each colour is the scene's own edge as it looks there: a few rows along the canvas's top and along the bottom of
// its visible part, averaged, a few times a second, then covered as the scene is there (by the scrim,
// #dark-overlay, and Work's veil: black, or ivory in light mode), as the tints sit above both. So the bottom takes the sweater's colour and the top
// the room's, in either theme, and both follow the sections' washes. The body's background takes the top colour, for
// where Safari shows the page's own background instead (the page pulled past its top). CSS eases each change.
//
// While the theme changes (sceneTheme.js) the edges are read more often and eased only from one reading to the next,
// so they turn with the scene. With the scene not drawing, they ease as the page does (styles.css, .theme-anim).

import { veilDarkAt, onVeilUpdate } from './backgroundVeil.js';

const EVERY_MS = 250;   // how often the edges are read
const THEME_MS = 80;    // and while the theme changes
const THEME_EASE = 'background-color 100ms linear'; // from one of those readings to the next
const ROWS_CSS = 6;     // how deep a band along each edge is averaged, in CSS px
const SAMPLES = 16;     // points across the width
const SCRIM_EDGE = 0.65; // #dark-overlay's radial scrim along the screen's edges, at full opacity
const COVER_DARK = [0, 0, 0];
const COVER_LIGHT = [238, 231, 222]; // light mode's scrim and veil (#EEE7DE in styles.css)

export function createScreenEdges(canvas, { enabled = true } = {}) {
  const none = { capture() {} };
  if (!enabled || !canvas || typeof document === 'undefined') return none;
  const tintTop = document.querySelector('.screen-edge__tint--top');
  const tintBottom = document.querySelector('.screen-edge__tint--bottom');
  if (!tintTop || !tintBottom) return none;

  const c = document.createElement('canvas');
  c.width = SAMPLES; c.height = 2;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return none;
  const darkOverlay = document.getElementById('dark-overlay');

  let last = -1e9, have = false;
  const raw = { top: [6, 6, 7], bottom: [6, 6, 7] };
  const shown = { top: '', bottom: '' };

  let themeAt = 0, following = false; // the drawn frame's theme, 0 dark .. 1 light, and whether it is changing

  // Read the edges, after a frame is drawn (a WebGL canvas can only be read before the frame is shown).
  function capture(theme = 0) {
    const now = performance.now();
    const changing = theme > 0 && theme < 1;
    const arrived = following && !changing; // the change's last frame: read it at once
    if (!arrived && now - last < (changing ? THEME_MS : EVERY_MS)) return;
    last = now;
    themeAt = theme;
    following = changing;
    const ease = changing || arrived ? THEME_EASE : '';
    if (tintTop.style.transition !== ease) tintTop.style.transition = tintBottom.style.transition = ease;
    if (document.body.classList.contains('project-overlay-open')) return;
    const W = canvas.width, H = canvas.height;
    if (W < 2 || H < 2) return; // the scene's buffers are released under a project
    // The canvas can be taller than the screen (portrait phones): its visible part ends at the bottom of the screen.
    const cssH = parseFloat(canvas.style.height) || canvas.clientHeight || window.innerHeight;
    const k = H / cssH;
    const rows = Math.max(1, Math.round(ROWS_CSS * k));
    const bottom = Math.min(H, Math.round(Math.min(window.innerHeight || cssH, cssH) * k));
    try {
      ctx.drawImage(canvas, 0, 0, W, rows, 0, 0, SAMPLES, 1);
      ctx.drawImage(canvas, 0, Math.max(0, bottom - rows), W, rows, 0, 1, SAMPLES, 1);
      const d = ctx.getImageData(0, 0, SAMPLES, 2).data;
      raw.top = average(d, 0);
      raw.bottom = average(d, SAMPLES);
    } catch { return; }
    have = true;
    paint();
  }

  function paint() {
    if (!have) return;
    // The canvas fades in over the black page at the start.
    const shownOpacity = clamp01(parseFloat(canvas.style.opacity || '1'));
    const scrim = SCRIM_EDGE * clamp01(parseFloat(darkOverlay ? darkOverlay.style.opacity || '0' : '0'));
    set('top', tintTop, raw.top, shownOpacity, (1 - scrim) * (1 - veilDarkAt(0)));
    set('bottom', tintBottom, raw.bottom, shownOpacity, (1 - scrim) * (1 - veilDarkAt(100)));
  }

  // `fade`: the canvas's own opacity over the black page; `keep`: how much of the scene shows through what covers it.
  function set(edge, el, rgb, fade, keep) {
    // What covers the scene turns with it, mid-change; otherwise it is the page's theme.
    const light = following ? themeAt : document.documentElement.classList.contains('theme-light') ? 1 : 0;
    const [r, g, b] = rgb.map((v, i) => Math.round(v * fade * keep + (COVER_DARK[i] + (COVER_LIGHT[i] - COVER_DARK[i]) * light) * (1 - keep)));
    const col = `rgb(${r} ${g} ${b})`;
    if (col === shown[edge]) return;
    shown[edge] = col;
    el.style.backgroundColor = col;
    // Set on the body itself (not inherited, so only the body's style is recalculated).
    if (edge === 'top') document.body.style.backgroundColor = col;
  }

  // The scrim and the veil change with the scroll; the veil can cover the scene, which then stops drawing.
  onVeilUpdate(paint);
  // The theme changes what covers the scene, also while it isn't drawing.
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  return { capture };
}

function average(d, from) {
  let r = 0, g = 0, b = 0;
  for (let i = from; i < from + SAMPLES; i++) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; }
  return [r / SAMPLES, g / SAMPLES, b / SAMPLES];
}

function clamp01(x) { return Number.isFinite(x) ? (x < 0 ? 0 : x > 1 ? 1 : x) : 0; }
