// Phones: EYE CANDY and BEYOND PRETTY rise into the screen through a grainy progressive blur at its bottom edge.
// (Side by side, the 3D scene draws section 2's words and its shader does this itself: sceneText.js, ENTER_*.)
//
// A band fixed to the bottom of the screen, above the page's text and below the bottom bar: two backdrop blurs,
// each fading in further down (so the blur grows toward the edge), and a layer of film grain that moves in
// steps. Its top follows section 2's top edge until that passes BAND_TOP, so it only ever blurs section 2, never
// the screen above it. It shows while section 2 is still on its way up, fading as the words arrive and returning
// when you scroll back up; otherwise it's hidden and costs nothing. Off with prefers-reduced-motion.
const PHONE = matchMedia('(width <= 768px)');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
// Section 2's top, in screen heights from the top of the screen: no band at ENTER_DONE, full band from ENTER_FULL.
const ENTER_DONE = 0.04, ENTER_FULL = 0.5; // as sceneText.js's ENTER_DONE, ENTER_FULL
const BAND_TOP = 0.55; // the band's height: from here to the bottom of the screen (matches .enter-veil's height)
const LAYERS = [[5, 10], [14, 45]]; // [blur px, where it starts fading in, % of the band from its top]

let band = null;
let section = null;
let sectionTop = NaN, layoutAt = -1e9, layoutKey = '';
let lastOpacity = -1, lastShift = -1;
let raf = 0;

function grainUrl() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 90 + Math.random() * 110;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function build() {
  const el = document.createElement('div');
  el.className = 'enter-veil';
  el.setAttribute('aria-hidden', 'true');
  for (const [r, from] of LAYERS) {
    const l = document.createElement('div');
    l.className = 'enter-veil__blur';
    l.style.setProperty('--r', `${r}px`);
    l.style.setProperty('--from', `${from}%`);
    el.appendChild(l);
  }
  const wrap = document.createElement('div');
  wrap.className = 'enter-veil__grain';
  const grain = document.createElement('div');
  grain.className = 'enter-veil__grain-layer';
  grain.style.backgroundImage = `url(${grainUrl()})`;
  wrap.appendChild(grain);
  el.appendChild(wrap);
  document.body.appendChild(el);
  return el;
}

// Section 2's place on the page, cached: refreshed every 500 ms or when the window changes size.
function layout() {
  const now = performance.now();
  const key = `${window.innerWidth}x${window.innerHeight}`;
  if (key === layoutKey && now - layoutAt < 500 && Number.isFinite(sectionTop)) return;
  layoutAt = now; layoutKey = key;
  section = section && section.isConnected ? section : document.querySelector('.content-section[data-section="2"]');
  let t = 0;
  for (let n = section; n; n = n.offsetParent) t += n.offsetTop || 0;
  sectionTop = section ? t : NaN;
}

function update() {
  raf = 0;
  let e = 0, shift = 0;
  const vh = window.innerHeight || 1;
  if (PHONE.matches && !REDUCED.matches) {
    layout();
    if (Number.isFinite(sectionTop)) {
      const y = window.smoothScroll?.scrollCurrent ?? window.scrollY;
      const left = (sectionTop - y) / vh;
      const k = Math.min(1, Math.max(0, (left - ENTER_DONE) / (ENTER_FULL - ENTER_DONE)));
      e = left >= 1 ? 0 : k * k * (3 - 2 * k); // not on screen yet: nothing to blur
      shift = Math.round(Math.max(0, left - BAND_TOP) * vh);
    }
  }
  const o = Math.round(e * 100) / 100;
  if (o === lastOpacity && (o === 0 || shift === lastShift)) return;
  if (!band) { if (o === 0) return; band = build(); }
  if (o !== lastOpacity) {
    band.style.opacity = String(o);
    band.classList.toggle('enter-veil--on', o > 0);
  }
  if (o > 0 && shift !== lastShift) { band.style.transform = `translate3d(0, ${shift}px, 0)`; lastShift = shift; }
  lastOpacity = o;
}

const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };

function init() {
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  PHONE.addEventListener?.('change', schedule);
  REDUCED.addEventListener?.('change', schedule);
  schedule();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
