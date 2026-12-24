import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

// The page's painting, warmed up under the loading screen (Chromium).
//
// Chrome draws the page with GPU shaders it builds the first time something needs them: one for text blurred by so
// much, one for a gradient inside a rounded clip, and so on. The home page needs about sixty, 10 to 150 ms each, and
// it holds the whole picture still while it waits for one. On a first visit that came to two or three seconds of
// hitches on the way from About down through the cards, on a fast PC. Painting it all once while the loading screen
// still covers everything gets them built there. They are then kept on the visitor's disk, so a later visit skips it.
//
// The page is passed under the loading screen at half size, a screenful at a time, with what waits to be revealed
// showing, and beside it small samples of what that doesn't bring up (KINDS). It only touches `translate`, `scale` and a
// style sheet of its own (the smooth scroll owns `transform`), and puts everything back.

const SCALE = 0.5;           // the shaders don't depend on the size, and half the size is half the steps
const DWELL_MS = 60;         // a step lasts at least this, and until the frames have run evenly for a while
const EVEN_MS = 40;
const ROUGH_MS = 24;         // a frame longer than this is still building something
const MAX_MS = 1600;         // a slow GPU: whatever is left is built on the way, as before, and later visits don't wait for it again
const BLURS = [10, 6, 4.5, 3, 2.2, 1.5, 1, 0.6, 0.3]; // the radii a reveal's blur passes through (CSS px)
const SEEN_KEY = 'paint-warmed';
const SEEN_DAYS = 14;

const frame = () => new Promise((r) => requestAnimationFrame(r));
const HIDDEN = ':is([style*="opacity: 0;"], [style*="visibility: hidden"])';
const STYLE = `
html.is-warming #content ${HIDDEN} { visibility: visible !important; opacity: 0.5 !important; }
html.is-warming #content ${HIDDEN}:not(svg *) { filter: blur(var(--warm-blur, 0)) !important; }
html.is-warming #content [style*="clip-path"] { clip-path: inset(1% 0 0 0) !important; }
.warm-swatches { position: fixed; left: 0; top: 0; z-index: 1; width: 480px; display: flex; flex-wrap: wrap; font: 16px sans-serif; color: #fff; }
.warm-swatches > * { display: block; width: 120px; height: 60px; }
.warm-swatches svg:first-child { border-radius: 12px; overflow: hidden; }
.warm-swatches .w-layer { will-change: transform, filter, opacity; }
.warm-swatches .w-round { border-radius: 12px; overflow: hidden; }
.warm-swatches .w-ring { border-radius: 12px; padding: 1px; background: linear-gradient(#f88, #222 50%, #aaa); -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0); -webkit-mask-composite: xor; mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0); mask-composite: exclude; }`;
// The card pictures' drawn lines and shapes, which their own reveals keep at no length until they play.
const DRAWING = `<svg viewBox="0 0 120 60"><defs><linearGradient id="warm-g"><stop stop-color="#fff"/><stop offset=".5" stop-color="#888"/><stop offset="1" stop-color="#222"/></linearGradient></defs>
<path d="M4 50C30 4 60 60 116 8" fill="none" stroke="url(#warm-g)" stroke-width="3" stroke-linecap="round"/><path d="M4 58C30 14 60 60 116 18V58Z" fill="url(#warm-g)" opacity=".5"/><path d="M8 8L30 8L20 24Z" fill="#fff"/></svg>`;

// The kinds of paint the page's passage doesn't bring up by itself: they belong to states it isn't in while it waits
// (a reveal's blur at its real size, a glow added to the picture, the nav's ring, the cursor's inversion, ...).
const layer = (css, inner = 'Aa', cls = '') => `<div class="w-layer ${cls}" style="${css}">${inner}</div>`;
const KINDS = [
  ...[0.5, 1.2, 2, 3.2, 5, 8, 12].map((r) => layer(`filter:blur(${r}px)`)),
  ...['plus-lighter', 'difference'].flatMap((m) => [
    layer(`mix-blend-mode:${m}`), layer(`mix-blend-mode:${m};opacity:.5`), layer(`mix-blend-mode:${m};background:#fff;border-radius:50%`),
    layer(`mix-blend-mode:${m};opacity:.5;filter:blur(3px)`)]),
  layer('', '', 'w-ring'), layer('opacity:.5', '', 'w-ring'),
  layer('filter:brightness(0) saturate(100%) invert(72%) sepia(24%) saturate(1039%) hue-rotate(303deg) brightness(102%)'),
  layer('filter:brightness(0) invert(1)'), layer('filter:drop-shadow(0 2px 22px #0006)'), layer('filter:drop-shadow(0 0 12px #fff2);opacity:.5'),
  layer('background:radial-gradient(#f00,#a00 30%,#500 60%,#0000)', '', 'w-round'),
  layer('background:radial-gradient(#f00,#c00 15%,#a00 30%,#800 45%,#500 60%,#300 80%,#0000)', '', 'w-round'),
  layer('background:linear-gradient(#f00,#c00 10%,#a00 20%,#900 30%,#800 40%,#700 50%,#600 60%,#500 70%,#300 80%,#0000)'),
  layer('opacity:.5', '<div style="height:60px;border-radius:9px;background:linear-gradient(#f00,#a00 40%,#0000)"></div>', 'w-round'),
  layer('background:#111'), layer('rotate:3deg;background:#111;opacity:.9'),
  `<svg viewBox="0 0 120 60"><filter id="warm-m"><feMorphology radius="3" operator="dilate"/><feGaussianBlur stdDeviation="4"/></filter><rect x="20" y="15" width="80" height="30" rx="6" fill="#fff" filter="url(#warm-m)"/></svg>`,
].join('');
/** Blurred words in a canvas, as section 2's are drawn for the scene (sceneText.js). */
function drawBlurredWords() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx || !('filter' in ctx)) return;
  ctx.fillStyle = '#fff'; ctx.font = '40px sans-serif';
  [0, 0.6, 1.5, 2.5, 4, 7, 10].forEach((r, i) => { ctx.filter = r ? `blur(${r}px)` : 'none'; ctx.fillText('Eye candy', 10, 36 + i * 34); });
  return c;
}

/** The browser and its version, if this is Chromium (the only one that gains). */
const engine = () => {
  const b = navigator.userAgentData && navigator.userAgentData.brands && navigator.userAgentData.brands.find((x) => x.brand === 'Chromium');
  return b ? b.version : '';
};
function warmedBefore(version) {
  try {
    const [v, at] = (localStorage.getItem(SEEN_KEY) || '').split('@');
    return v === version && Date.now() - Number(at) < SEEN_DAYS * 864e5;
  } catch { return false; }
}

/** Whether there is anything to gain: Chromium, and not warmed lately. (Pictures may still be on their way.) */
export function needsWarmPaint() {
  const version = engine();
  return !!version && !warmedBefore(version) && document.readyState !== 'loading' && !document.hidden;
}

/** @param {() => void} [onCalm]  called once the shaders that take time are built and only easy steps are left */
export async function warmPaint(onCalm = () => {}) {
  const content = document.getElementById('content'), version = engine();
  if (!content) return;
  const root = document.documentElement, t0 = performance.now();
  const H = window.innerHeight, pageH = content.scrollHeight * SCALE;
  const hidden = [...content.querySelectorAll(HIDDEN)].filter((el) => !el.ownerSVGElement);
  const about = document.querySelector('.content-section[data-section="3"]');
  const blur = (turn) => hidden.forEach((el, i) => el.style.setProperty('--warm-blur', `${BLURS[(i + turn * 4) % BLURS.length] / SCALE}px`));

  const style = document.createElement('style');
  style.textContent = STYLE;
  const swatches = document.createElement('div');
  swatches.className = 'warm-swatches';
  swatches.setAttribute('aria-hidden', 'true');
  swatches.innerHTML = DRAWING + DRAWING.replace(/warm-g/g, 'warm-h') + KINDS;
  const words = drawBlurredWords();
  if (words) swatches.appendChild(words);
  // Anything that measures the page while it is moved measures it wrong: it's done again at the end.
  let measured = false;
  const onRefresh = () => { measured = true; };
  ScrollTrigger.addEventListener('refresh', onRefresh);
  const late = () => performance.now() - t0 > MAX_MS; // (also where no two frames are ever quick)
  const settle = async () => {
    const from = performance.now();
    let last = await frame(), rough = last, calm = true;
    do {
      const t = await frame();
      if (t - last > ROUGH_MS) { rough = t; calm = false; }
      last = t;
    } while ((last - from < DWELL_MS || last - rough < EVEN_MS) && !late());
    return calm;
  };

  let through = false;
  try {
    document.head.appendChild(style);
    document.body.appendChild(swatches);
    root.classList.add('is-warming');
    content.style.transformOrigin = '50% 0';
    content.style.scale = String(SCALE);
    blur(0);
    const aboutY = about ? about.offsetTop * SCALE : -1;
    for (let y = H; ; y += H) {
      content.style.translate = `0 ${-Math.min(y, pageH - H)}px`;
      const calm = await settle();
      if (aboutY >= y - H * 0.5 && aboutY < y + H * 0.5) for (const turn of [1, 2]) { blur(turn); await settle(); }
      if (calm && y > aboutY + H) onCalm(); // past About and the first cards
      if (y >= pageH - H || late()) break;
    }
    through = true;
  } finally {
    content.style.translate = content.style.scale = content.style.transformOrigin = '';
    hidden.forEach((el) => el.style.removeProperty('--warm-blur'));
    swatches.remove();
    await frame(); await frame(); // the observers' last news of the moved page come while it is still marked
    root.classList.remove('is-warming');
    style.remove();
    ScrollTrigger.removeEventListener('refresh', onRefresh);
    if (measured) ScrollTrigger.refresh();
    if (through) try { localStorage.setItem(SEEN_KEY, `${version}@${Date.now()}`); } catch { /* private mode */ }
  }
}
