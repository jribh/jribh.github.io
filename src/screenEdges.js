// Touch devices: the 3D scene carried on under the browser's status bar and bottom toolbar.
//
// iOS 26 Safari clips position: fixed elements to the part of the screen its bars leave clear, so the canvas can't
// reach under the clock or the floating toolbar, however tall it is or wherever it's placed. What Safari does draw
// there is the page itself, as it scrolls. So two strips in the page, kept at the screen's top and bottom edges by
// script, show the canvas's own top and bottom rows (copied after each frame), stretched down the strip.
//
// A row stretched vertically looks the same wherever the strip sits, so a strip may lag a fast scroll by a frame or
// two without it showing: its inner end runs far in behind the canvas (MARGIN_VH) and its outer end well past the
// bar (EXT). The glass's reeds are vertical, so they carry on unbroken; the head's framing doesn't change. The scrim
// and Work's veil (#dark-overlay, #blinds-overlay) are fixed too, so each strip has its own copy of them.
//
// The bottom strip stops at the end of the page, so it never makes the page longer: there, and when the page is
// pulled past its end, the page's background shows: the body's, set to the bottom row's average colour.
//
// Console: window.__screenEdges.insets(top, bottom) clips the scene as Safari's bars would (CSS px), to see the strips
// in a desktop browser's phone emulation; insets(0, 0) undoes it.

import { veilEdges, onVeilUpdate } from './backgroundVeil.js';

const EXT = 420;           // px beyond the screen's edge: the bar, and a rubber-band pull past it
const MARGIN_VH = 0.4;     // px behind the canvas, as a fraction of the screen's height
const ROWS_CSS = 2;        // CSS px of the canvas's edge averaged into the strip (evens out the grain)
const MAX_W = 1024;        // the strip's own width in pixels at most
const AVG_EVERY_MS = 300;  // how often the page background takes the bottom row's colour

export function createScreenEdges(canvas, { enabled = true } = {}) {
  const none = { capture() {}, refresh() {} };
  if (!enabled || !canvas || typeof document === 'undefined') return none;

  const root = document.createElement('div');
  root.className = 'screen-edges';
  root.setAttribute('aria-hidden', 'true');
  const strip = (side) => {
    const el = document.createElement('div');
    el.className = `screen-edges__strip screen-edges__strip--${side}`;
    const c = document.createElement('canvas');
    c.className = 'screen-edges__row';
    c.width = 1; c.height = 1;
    const scrim = document.createElement('div');
    scrim.className = 'screen-edges__scrim';
    const veil = document.createElement('div');
    veil.className = 'screen-edges__veil';
    el.append(c, scrim, veil);
    root.appendChild(el);
    return { el, c, ctx: c.getContext('2d', { alpha: false }), scrim, veil, y: NaN, h: NaN, has: false, scrimA: '', veilA: -1 };
  };
  const T = strip('top');
  const B = strip('bottom');
  document.body.appendChild(root);
  if (!T.ctx || !B.ctx) { root.remove(); return none; }

  const avgC = document.createElement('canvas');
  avgC.width = 8; avgC.height = 1;
  const avgCtx = avgC.getContext('2d', { willReadFrequently: true });

  const darkOverlay = document.getElementById('dark-overlay');
  const headContainer = document.getElementById('head-container');

  // Debug insets (see above); 0 on a real device, where Safari's own bars do the clipping.
  let insetTop = 0, insetBottom = 0;
  // The body's height: the bottom strip ends there (an absolute element past it would lengthen the page).
  let docH = Infinity;
  let canvasCssH = 0, vh = window.innerHeight || 1;
  let frame = 0, lastAvg = 0, opacity = '', ready = false, bodyBg = '';

  function measure() {
    vh = window.innerHeight || 1;
    canvasCssH = parseFloat(canvas.style.height) || canvas.clientHeight || vh;
  }
  // Where the canvas's visible part ends, from the top of the screen's clear area.
  const bottomEdge = () => Math.max(insetTop + 1, Math.min(vh, canvasCssH) - insetBottom);

  function setStrip(s, y, h) {
    y = Math.round(y); h = Math.max(0, Math.round(h));
    if (y !== s.y) { s.y = y; s.el.style.transform = `translate3d(0, ${y}px, 0)`; }
    if (h !== s.h) { s.h = h; s.el.style.height = `${h}px`; }
  }

  function place() {
    const y = window.scrollY || 0;
    const m = vh * MARGIN_VH;
    setStrip(T, y + insetTop - EXT, EXT + m);
    const bTop = y + bottomEdge() - m;
    setStrip(B, bTop, Math.min(EXT + m, docH - bTop));
  }

  // The scrim and the veil over each strip, as they are along the screen's edge.
  function shade() {
    const s = darkOverlay ? (darkOverlay.style.opacity || '0') : '0';
    if (s !== T.scrimA) { T.scrimA = B.scrimA = s; T.scrim.style.opacity = s; B.scrim.style.opacity = s; }
    const v = veilEdges();
    const at = (p) => (v.visible ? Math.min(clamp01((p - v.t) / 24), clamp01((v.b - p) / 24)) : 0);
    const vt = at(100 * insetTop / vh), vb = at(100 * bottomEdge() / vh);
    if (vt !== T.veilA) { T.veilA = vt; T.veil.style.opacity = String(vt); }
    if (vb !== B.veilA) { B.veilA = vb; B.veil.style.opacity = String(vb); }
  }

  // The page's background beyond the end of the page: the bottom row's average colour, shaded as the strip is.
  function pageBackground(now) {
    if (now - lastAvg < AVG_EVERY_MS || !avgCtx || !B.has) return;
    lastAvg = now;
    try {
      avgCtx.drawImage(B.c, 0, 0, B.c.width, 1, 0, 0, avgC.width, 1);
      const d = avgCtx.getImageData(0, 0, avgC.width, 1).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      const k = (1 - 0.62 * (parseFloat(B.scrimA) || 0)) * (1 - B.veilA) / n;
      // Set on the body (not inherited, so only the body's style is recalculated), whose background is the page's.
      const col = `rgb(${Math.round(r * k)} ${Math.round(g * k)} ${Math.round(b * k)})`;
      if (col !== bodyBg) { bodyBg = col; document.body.style.backgroundColor = col; }
    } catch { /* a tainted or lost canvas: keep the last colour */ }
  }

  // After each frame of the scene (the WebGL canvas can only be read before the frame is shown): copy one edge's
  // rows, top and bottom on alternate frames, and keep the strips in place.
  function capture() {
    if (document.body.classList.contains('project-overlay-open')) return;
    const W = canvas.width, H = canvas.height;
    if (W < 2 || H < 2) return; // the scene's buffers are released under a project
    const o = canvas.style.opacity || '0';
    if (o !== opacity) { opacity = o; root.style.opacity = o; }
    if (!canvasCssH) measure();
    const k = H / canvasCssH;
    const rows = Math.max(1, Math.round(ROWS_CSS * k));
    const s = (frame++ & 1) ? B : T;
    const y0 = s === T
      ? Math.round(insetTop * k)
      : Math.min(H - rows, Math.round(bottomEdge() * k) - rows);
    const w = Math.min(W, MAX_W);
    if (s.c.width !== w) { s.c.width = w; s.c.height = 1; }
    s.ctx.imageSmoothingEnabled = true;
    s.ctx.imageSmoothingQuality = 'high';
    try { s.ctx.drawImage(canvas, 0, Math.max(0, y0), W, rows, 0, 0, w, 1); s.has = true; } catch { return; }
    if (!ready && T.has && B.has) { ready = true; root.classList.add('is-ready'); }
    shade();
    place();
    pageBackground(performance.now());
  }

  // The shading follows the veil and the scrim as the page sets them (also while the veil covers the scene, which
  // then stops drawing, so capture() stops running).
  onVeilUpdate(() => { if (ready) shade(); });
  let raf = 0;
  const onScroll = () => { place(); };
  const onResize = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; measure(); place(); });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver((entries) => {
      const e = entries[entries.length - 1];
      const box = e.borderBoxSize && (e.borderBoxSize[0] || e.borderBoxSize);
      docH = (box && box.blockSize) || e.contentRect.height || Infinity;
      place();
    }).observe(document.body);
  }

  window.__screenEdges = {
    insets(top = 0, bottom = 0) {
      insetTop = Math.max(0, top); insetBottom = Math.max(0, bottom);
      measure();
      if (headContainer) {
        headContainer.style.clipPath = insetTop || insetBottom
          ? `inset(${insetTop}px 0 ${Math.max(0, headContainer.clientHeight - (vh - insetBottom))}px 0)`
          : '';
      }
      place();
    },
  };

  return { capture, refresh() { measure(); place(); } };
}

function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
