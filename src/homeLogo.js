// Phones: the logo above the head (.home-logo) leaves through the top of the screen as the copy does. The copy passes
// under the top edge (.screen-edge--top in styles.css: three backdrop blurs of 2, 6 and 14 px, each faded out by its
// mask, and a tint of the scene's edge colour over them), blurring more and sinking into the tint as it goes. The
// logo rests inside that band, so it sits above it (or it would rest blurred); instead it takes the band's blur and
// fade itself, row by row, the band squeezed to end at the logo's resting top so it rests sharp.
//
// The logo is about as tall as that band, so one blur for the whole of it (as it was) took it all soft at once. Each
// row instead takes the band's value at its height on the screen: the sharp logo and a blurred copy (8 px) crossfade
// by masks drawn in screen space (the copy adds light over the sharp one, so the sum stays whole), and both fade by
// the tint's own curve. The copy has taken over by the time the band's blur reaches 4 px: crossfading further down
// left a ghost of the sharp edges in rows that should have been soft.
//
// Cost: while the logo is in the band, two 96 px masks rewritten per frame of scroll; no filter changes.

const PHONE = matchMedia('(width <= 768px)');
const BLURS = [[2, 0.55, 1], [6, 0.35, 0.75], [14, 0.15, 0.5]]; // the top edge's blur layers: px, mask solid to, mask clear at
const TINT = [[0, 1], [0.18, 0.85], [0.4, 0.55], [0.65, 0.22], [0.85, 0.06], [1, 0]]; // its tint mask's stops
const TAKEOVER = 4; // the band's blur (px) by which the blurred copy (8 px, styles.css) has replaced the sharp logo
const STEPS = 20;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// What the band does at f (0 its top, 1 its bottom): how much of the blurred copy shows, and how much of the tint covers.
function edgeAt(f) {
  let s2 = 0;
  for (const [px, solid, clear] of BLURS) {
    const a = 1 - clamp01((f - solid) / (clear - solid));
    s2 += (px * a) * (px * a); // stacked blurs add as variances
  }
  let tint = 0;
  for (let i = 1; i < TINT.length; i++) {
    const [f0, a0] = TINT[i - 1], [f1, a1] = TINT[i];
    if (f <= f1) { tint = a0 + (a1 - a0) * clamp01((f - f0) / (f1 - f0)); break; }
  }
  return { soft: clamp01(Math.sqrt(s2) / TAKEOVER), tint };
}

// The band's curves, sampled once.
const SAMPLES = Array.from({ length: STEPS + 1 }, (_, i) => ({ f: i / STEPS, ...edgeAt(i / STEPS) }));

function init() {
  const logo = document.querySelector('.home-logo');
  if (!logo) return;
  const sharp = logo.querySelector('.home-logo__img:not(.home-logo__img--soft)');
  const soft = logo.querySelector('.home-logo__img--soft');
  if (!sharp || !soft) return;

  let restTop = 0, height = 0, pad = 0, band = 1, measured = false;
  const measure = () => {
    if (!PHONE.matches) return;
    restTop = logo.offsetTop;
    height = logo.offsetHeight;
    pad = -soft.offsetTop; // the copy's padding, room for its blur
    band = Math.max(restTop, 24); // ends at the logo's top (a little lower if the logo all but touches the screen's top)
    measured = height > 0;
  };
  window.addEventListener('resize', () => { measured = false; }, { passive: true });

  // Desktop scrolls #content with a transform and keeps the body still (smoothScroll.js); touch devices scroll natively.
  const scrollY = () => {
    const ss = window.smoothScroll;
    if (ss && !ss.isTouchDevice && typeof ss.scrollCurrent === 'number') return { y: ss.scrollCurrent, moved: true };
    return { y: window.scrollY || 0, moved: false };
  };

  const setMask = (el, m) => { el.style.webkitMaskImage = m; el.style.maskImage = m; };

  let lastY = NaN, lastKey = '';
  const tick = () => {
    requestAnimationFrame(tick);
    if (!PHONE.matches || window.__projectOverlayOpen) return;
    if (!measured) { measure(); lastY = NaN; lastKey = ''; }
    const { y, moved } = scrollY();
    if (y === lastY) return;
    lastY = y;
    const top = restTop - y; // the logo's top on the screen
    const inBand = top < band;
    const hidden = top + height <= 0;
    const transform = moved && !hidden ? `translate(-50%, ${-y}px)` : '';
    const key = (inBand && !hidden ? y : 'rest') + '|' + hidden + '|' + transform;
    if (key === lastKey) return;
    lastKey = key;
    logo.style.transform = transform;
    logo.style.visibility = hidden ? 'hidden' : '';
    if (!inBand || hidden) {
      setMask(sharp, '');
      setMask(soft, '');
      soft.style.visibility = '';
      return;
    }
    // Both masks in the logo's own pixels: the band's f at a row is its height on the screen over the band's.
    let ms = '', mb = '';
    for (const s of SAMPLES) {
      const at = s.f * band - top;
      const a = 1 - s.tint;
      ms += `,rgb(0 0 0/${(a * (1 - s.soft)).toFixed(3)}) ${at.toFixed(1)}px`;
      mb += `,rgb(0 0 0/${(a * s.soft).toFixed(3)}) ${(at + pad).toFixed(1)}px`;
    }
    setMask(sharp, `linear-gradient(to bottom${ms})`);
    setMask(soft, `linear-gradient(to bottom${mb})`);
    soft.style.visibility = 'visible';
  };
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
