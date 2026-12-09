// Touch devices: the colours the scene fades into at the top and bottom edges of the screen (.screen-edge__tint in
// styles.css), which Safari carries on under its status bar and toolbar.
//
// Each colour is the scene's own edge as it looks there: a few rows along the canvas's top and along the bottom of
// its visible part, averaged, a few times a second, then darkened by what lies over the scene there (the scrim,
// #dark-overlay, and Work's veil), as the tints sit above both. So the bottom takes the sweater's colour and the top
// the room's, in either theme, and both follow the sections' washes. The body's background takes the top colour, for
// where Safari shows the page's own background instead (the page pulled past its top). CSS eases each change.

import { veilEdges, onVeilUpdate } from './backgroundVeil.js';

const EVERY_MS = 250;   // how often the edges are read
const ROWS_CSS = 6;     // how deep a band along each edge is averaged, in CSS px
const SAMPLES = 16;     // points across the width
const SCRIM_EDGE = 0.65; // #dark-overlay's radial scrim along the screen's edges, at full opacity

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

  // Read the edges, after a frame is drawn (a WebGL canvas can only be read before the frame is shown).
  function capture() {
    const now = performance.now();
    if (now - last < EVERY_MS) return;
    last = now;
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
    const v = veilEdges();
    const veilAt = (p) => (v.visible ? Math.min(clamp01((p - v.t) / 24), clamp01((v.b - p) / 24)) : 0);
    set('top', tintTop, raw.top, shownOpacity * (1 - scrim) * (1 - veilAt(0)));
    set('bottom', tintBottom, raw.bottom, shownOpacity * (1 - scrim) * (1 - veilAt(100)));
  }

  function set(edge, el, rgb, keep) {
    const col = `rgb(${Math.round(rgb[0] * keep)} ${Math.round(rgb[1] * keep)} ${Math.round(rgb[2] * keep)})`;
    if (col === shown[edge]) return;
    shown[edge] = col;
    el.style.backgroundColor = col;
    // Set on the body itself (not inherited, so only the body's style is recalculated).
    if (edge === 'top') document.body.style.backgroundColor = col;
  }

  // The scrim and the veil change with the scroll; the veil can cover the scene, which then stops drawing.
  onVeilUpdate(paint);

  return { capture };
}

function average(d, from) {
  let r = 0, g = 0, b = 0;
  for (let i = from; i < from + SAMPLES; i++) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; }
  return [r / SAMPLES, g / SAMPLES, b / SAMPLES];
}

function clamp01(x) { return Number.isFinite(x) ? (x < 0 ? 0 : x > 1 ? 1 : x) : 0; }
