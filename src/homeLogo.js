// Phones: the logo above the head (.home-logo) leaves through the top of the screen as the copy does. The copy passes
// under the top edge (.screen-edge--top in styles.css: three backdrop blurs of 2, 6 and 14 px, each faded out by its
// mask, and a tint of the scene's edge colour over them), blurring more and sinking into the tint as it goes. The
// logo rests inside that band, so it sits above it (or it would rest blurred); instead it takes the band's blur and
// fade itself, by where its centre is, the band squeezed to end at the logo's resting place so it rests sharp.
//
// Cost: while the first screen is in view, one small element's filter and opacity per frame of scroll; nothing else.

const PHONE = matchMedia('(width <= 768px)');
const BAND = 112; // the top edge's height (without the safe area); its blur layers and tint, from the screen's top down:
const BLURS = [[2, 0.55, 1], [6, 0.35, 0.75], [14, 0.15, 0.5]]; // px, mask solid to, mask clear at
const TINT = [[0, 1], [0.18, 0.85], [0.4, 0.55], [0.65, 0.22], [0.85, 0.06], [1, 0]]; // its mask's stops

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// What the band does at f (0 its top, 1 its bottom): the blur (px) and how much of the tint covers.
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
  return { blur: Math.sqrt(s2), tint };
}

function init() {
  const logo = document.querySelector('.home-logo');
  if (!logo) return;
  const tint = document.querySelector('.screen-edge__tint--top');

  let restCentre = 0, band = BAND, measured = false;
  const measure = () => {
    if (!PHONE.matches) return;
    restCentre = logo.offsetTop + logo.offsetHeight / 2;
    band = Math.min(Math.max(BAND, tint ? tint.offsetHeight : 0), restCentre); // with the safe area; ends at the logo
    measured = restCentre > 0;
  };
  window.addEventListener('resize', () => { measured = false; }, { passive: true });

  // Desktop scrolls #content with a transform and keeps the body still (smoothScroll.js); touch devices scroll natively.
  const scrollY = () => {
    const ss = window.smoothScroll;
    if (ss && !ss.isTouchDevice && typeof ss.scrollCurrent === 'number') return { y: ss.scrollCurrent, moved: true };
    return { y: window.scrollY || 0, moved: false };
  };

  let lastY = NaN, lastKey = '';
  const tick = () => {
    requestAnimationFrame(tick);
    if (!PHONE.matches || window.__projectOverlayOpen) return;
    if (!measured) { measure(); lastY = NaN; }
    const { y, moved } = scrollY();
    if (y === lastY) return;
    lastY = y;
    const f = (restCentre - y) / band;
    let filter = '', opacity = '', transform = moved ? `translate(-50%, ${-y}px)` : '', hidden = false;
    if (f <= 0) hidden = true;
    else if (f < 1) {
      const e = edgeAt(f);
      filter = e.blur > 0.05 ? `blur(${e.blur.toFixed(2)}px)` : '';
      opacity = (1 - e.tint).toFixed(3);
    }
    if (hidden) { opacity = '0'; transform = ''; }
    const key = filter + '|' + opacity + '|' + transform;
    if (key === lastKey) return;
    lastKey = key;
    logo.style.filter = filter;
    logo.style.opacity = opacity;
    logo.style.transform = transform;
    logo.style.visibility = hidden ? 'hidden' : '';
  };
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
