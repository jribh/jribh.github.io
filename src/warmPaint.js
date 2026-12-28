// The page's painting, warmed up behind the loading screen (Chromium, first visits).
//
// Chrome draws the page with GPU shaders it builds the first time something needs them: one for a gradient with round
// corners, one for a tilted layer, one for a photo, and so on, 60 to 190 ms each on a Mac, holding the picture still
// meanwhile. The home page is made of as few kinds as it can be (see "Kinds of paint" in CLAUDE.md); the ones left are
// painted here once, as small samples over the loading screen, too faint to be seen (under it, Chrome leaves out what is
// covered). Asked for in the same frame they are built side by side, so all of them take little longer than two or
// three on the way down the page did. That is done as soon as the logo is drawn, usually while the head is still on its
// way. Chrome keeps them on the visitor's disk: a later visit skips this.
//
// Which sample brings up which shader is by trial (Chrome's trace, category gpu.dawn, "CreatePipelineAsyncEvent"): a
// shader depends on the kind of paint, on whether its picture fills its texture (hence the sizes; the first three have to
// stay in the corner), on what it is clipped by, and on whether the layer it is in also holds drawn paths (hence the two
// sheets). Chrome on Windows (Skia Graphite over Direct 3D, whose compiler takes 20 to 80 ms a shader) names them in the
// trace: category disabled-by-default-skia.shaders, beside the "CompileShaderFXC" slices. What follows the 6px blur in
// LAYERS, and the veil's gradient, were found there. The layers among them have to stay without text (which reaches over
// the edge), of that size (FULL), starting on a whole pixel (.p) and whole within the sheet, or they don't fill their
// textures. All of it has to fit a short laptop's window (it is 500 px tall): what is below the edge isn't drawn.

const LEAST_MS = 90;         // it lasts at least this, and until the frames have run evenly for a while
const EVEN_MS = 50;
const ROUGH_MS = 24;         // a frame longer than this is still building something
const MAX_MS = 1600;         // a slow GPU: whatever is left is built on the way
const SEEN_KEY = 'paint-warmed-5'; // (another number when the samples change)
const SEEN_DAYS = 14;

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAgAAAQABAAD//gAPTGF2YzYwLjMuMTAwAP/bAEMACD4+ST5JVVVVVVVVZF1kaGhoZGRkZGhoaHBwcIODg3BwcGhocHB8fIODj5OPh4eDh5OTm5uburqystnZ4P/////EAE0AAQEAAAAAAAAAAAAAAAAAAAAHAQEBAQAAAAAAAAAAAAAAAAAABAUQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAgACADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCdAIGkAAAAAA//2Q==';
const GRAIN = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAApUlEQVQY0xXKwWfCYQCA4e+PyC4T2SUjXWZMly4Z0yWRXRKzy4x06ZJIlxmzSyJdEumyS0a6JKZLIrt0SX/Nr+c7Pe/hDSGEVJIkT+xxyQxr/OIfQ068cMQDH9jkjKc4lESHC16zwg+umY1DXQy44x3fOOGRxTi0xQ+vWGafK97wOQ7fYss8XznmPwtsxWEuznxkl79Ms8rPOGzELRsccs97vnN6AXCpfQln9Z30AAAAAElFTkSuQmCC'; // (see-through, as the grain's tile)
const LINEAR = 'background:linear-gradient(#f88,#844 40%,#2000)', RADIAL = 'background:radial-gradient(#f88,#844 40%,#2000)';
const TILT = 'transform:rotate(3deg)';

// As Work's veil has them (styles.css, .veil__dark): mixed colours are drawn by a shader of their own.
const VEIL = [0, 8, 24, 55, 100, 100, 55, 24, 8, 0].map((n) => `color-mix(in srgb, #844 ${n}%, transparent)`).join();

const DPR = window.devicePixelRatio || 1;
const FULL = `width:${64 / DPR}px;height:${64 / DPR}px`; // a layer that fills its texture: 64 pixels of the screen

const STYLE = `
.warm-samples { position: fixed; left: 0; top: 0; z-index: 10001; opacity: 0.004; width: 512px; height: 100vh; overflow: hidden; display: flex; flex-wrap: wrap; align-content: flex-start; pointer-events: none; font: 16px sans-serif; color: #fff; }
.warm-samples :is(.s, .sheet > *) { position: relative; display: block; width: 60px; height: 40px; }
.warm-samples .l { will-change: transform, opacity; }
.warm-samples .t { width: 128px; height: 128px; background: repeating-linear-gradient(#f003, #0f03 40px); }
.warm-samples--alone { left: 512px; width: 128px; }
.warm-samples .p { width: 64px; height: 64px; }
.warm-samples .r { border-radius: 9px; }
.warm-samples .c { border-radius: 9px; overflow: hidden; }
.warm-samples .sheet { width: 512px; display: flex; flex-wrap: wrap; will-change: transform; }
.warm-samples .sheet .c > * { display: block; width: 60px; height: 40px; }
.warm-faint { position: fixed; inset: 0; z-index: 10001; overflow: hidden; opacity: 0.004; pointer-events: none; }
.warm-bar { visibility: visible !important; }`;

// Layers of their own, as the browser puts them together: tilted, faint, in a rounded clip, with the page blurred
// behind them, and a canvas partly covered, as the scene's is when Work leaves.
const pair = '<div class="s l">Aa</div><div class="s l" style="margin:-30px 0 0 7px">Aa</div>';
const LAYERS = `
<div class="c l" style="width:128px;height:128px"><div class="l t" style="opacity:.5">Aa</div></div>
<div class="s l" style="opacity:.5;width:53px;height:35px;transform:translateY(-9px)">${pair}</div>
<canvas class="r" width="256" height="256" style="width:64px;height:64px"></canvas>
<div class="l t" style="${TILT}">Aa</div>
<div class="l t" style="${TILT};opacity:.5">Aa</div>
<div class="c l t"><div class="l t" style="${TILT}">Aa</div></div>
<div class="c l t"><div class="l t" style="${TILT};opacity:.5"></div></div>
<div class="s c l"><div class="s l" style="opacity:.5;${TILT}">${pair}</div></div>
<div class="s l" style="opacity:.5;${TILT}">${pair}</div>
<div class="s l" style="${TILT};opacity:.9;background:#211"></div>
<div class="s c l" style="-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)">Aa</div>
<div class="p"><div class="l t" style="${TILT};opacity:.5;${FULL}"></div></div>
<div class="p"><div class="c l t" style="${FULL}"><div class="l t" style="${TILT};${FULL}"></div></div></div>
<div class="p"><div class="c l t" style="${FULL}"><div class="l t" style="${TILT};opacity:.5;${FULL}"></div></div></div>`;

// On a sheet of its own: whether Chrome draws it as a round picture, or as a square one that it then clips, depends on what else
// is on the sheet and on the screen's scaling.
const ALONE = `
<div class="c l t" style="margin:24px;${FULL}"><div class="l t" style="opacity:.5;${FULL}"></div></div>`;

// The nav's glass, at full strength, over the loading screen's black (the blur of black is black, so it isn't seen). It comes in through eight strengths, each with a shader of its own, and which
// form of it the nav takes goes by its width and by whether it stands on whole pixels. All of them: small and on whole pixels, wide and between them.
const GLASS = [[16, 20, 40, 40], [16.375, 80.109, 587.25, 72.313]].map(([x, y, w, h]) => [0.5, 1, 1.5, 3, 4, 5, 9, 12]
  .map((n) => `<div style="position:fixed;left:${x}px;bottom:${y}px;z-index:10001;width:${w}px;height:${h}px;border-radius:16.8px;-webkit-backdrop-filter:blur(${n}px);backdrop-filter:blur(${n}px);pointer-events:none"></div>`).join('')).join('');

// The glass of "All projects" (allProjects.css): square, and with its colours lifted. At rest, and on its way in, between whole pixels: a shader each.
const PLAIN_GLASS = ['', 'opacity:0.5;transform:translateY(-6.3px)']
  .map((s) => `<div style="position:fixed;left:16px;bottom:200px;z-index:10001;width:173px;height:36px;-webkit-backdrop-filter:blur(9px) saturate(2.27);backdrop-filter:blur(9px) saturate(2.27);pointer-events:none;${s}"></div>`).join('');

// The site's cursor inverts what is under it, by a shader of its own (0.09 s at a visitor's first movement of the mouse): a black one, which leaves the black as it is.
const CURSOR = '<div style="position:fixed;left:80px;bottom:20px;z-index:10002;width:32px;height:32px;border-radius:50%;background:#000;mix-blend-mode:difference;will-change:transform;pointer-events:none"></div>';

// And one of the page's own pieces, which no sample stood in for: the bar at the foot, coming in as it does in the intro (move: how far it is, 0..1).
function rehearsal() {
  const stage = document.createElement('div'), bar = document.querySelector('.bottom-bar');
  stage.className = 'warm-faint';
  let move = () => {};
  if (bar) {
    const copy = bar.cloneNode(true), [left, right, ...links] = ['.bottom-bar__left', '.bottom-bar__right', '.navbar__link'].flatMap((q) => [...copy.querySelectorAll(q)]);
    for (const x of [copy, ...copy.querySelectorAll('*')]) { x.removeAttribute('id'); if (x.style) x.style.opacity = ''; }
    copy.classList.add('warm-bar');
    stage.append(copy);
    move = (k) => {
      const x = 12 * (1 - k) ** 2;
      copy.style.opacity = k;
      for (const [e, to] of [[left, -x], [right, x]]) { e.style.opacity = k; e.style.transform = `translate3d(${to}px, 0px, 0px)`; }
      for (const e of links) { e.style.opacity = k * k; e.style.transform = `translate3d(0px, ${8 * (1 - k)}px, 0px)`; }
    };
    move(0.02);
  }
  return { stage, move };
}

// What is painted within a layer...
const PAINT = `
<div class="r" style="${LINEAR}"></div>
<div class="c"><i class="r" style="${LINEAR};margin:8px -20px"></i></div>
<div style="${LINEAR}"></div>
<div style="background:linear-gradient(#f88,#844 40%,#200)"></div>
<div style="background:linear-gradient(#f00,#c00 10%,#a00 20%,#900 30%,#800 40%,#700 50%,#2000)"></div>
<div style="background:linear-gradient(${VEIL})"></div>
<div style="${RADIAL}"></div>
<div class="r" style="${RADIAL}"></div>
<img src="${PHOTO}" alt="" style="width:32px;height:32px">
<img src="${PHOTO}" alt="" style="width:32px;height:32px;${TILT}">
<div class="c"><i class="r" style="box-shadow:inset 0 0 0 1px #fff3"></i></div>
<div style="font-size:100px;line-height:40px">A</div>`;

// ...and in one with drawn paths, where the browser smooths the edges in another way.
const drawing = (id, end) => `<svg viewBox="0 0 60 40"><defs><linearGradient id="${id}"><stop stop-color="#f88"/><stop offset=".5" stop-color="#844"/><stop offset="1" stop-color="#200" stop-opacity="${end}"/></linearGradient></defs><path d="M2 38C15 4 30 40 58 8V38Z" fill="url(#${id})"/><path d="M8 8L30 8L20 24Z" fill="#fff"/></svg>`;
const DRAWN = `
<div class="c">${drawing('warm-a', 0.5)}</div>
<div>${drawing('warm-b', 1)}</div>
<div class="c"><svg viewBox="0 0 60 40"><path d="M-8 -8L70 8L20 54Z" fill="#fff8"/><path d="M-8 30C15 4 30 40 78 8V58Z" fill="#fff8"/></svg></div>
<div class="r" style="${LINEAR}"></div>
<div class="r" style="background:url(${GRAIN}) 0 0/16px"></div>
<div><svg viewBox="0 0 60 40"><path d="M4 30C20 4 40 36 56 10" fill="none" stroke="#fff8" stroke-width="2"/></svg></div>
<div class="c"><i class="r" style="${LINEAR};margin:8px -20px"></i></div>
<div class="c"><i class="r" style="box-shadow:inset 0 0 0 1px #fff3"></i></div>`;

const frame = () => new Promise((r) => requestAnimationFrame(r));

/** The browser's version, if this is Chromium (the only one that gains). */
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

/** Whether there is anything to gain: Chromium, and not done lately. */
function needsWarmPaint() {
  const version = engine();
  return !!version && !warmedBefore(version) && !document.hidden;
}

/** Once the frames run evenly again (what they needed is built), or after `most` ms. */
async function built(most, each) {
  const from = performance.now();
  let last = await frame(), rough = last;
  do {
    const t = await frame();
    each?.(t - from);
    if (t - last > ROUGH_MS) rough = t;
    last = t;
  } while ((last - from < LEAST_MS || last - rough < EVEN_MS) && last - from < most);
}

/** Paints the samples, where that helps. Resolves once they are built. */
export async function warmPaint() {
  if (!needsWarmPaint()) return;
  const version = engine();
  const samples = document.createElement('div');
  samples.setAttribute('aria-hidden', 'true');
  const style = document.createElement('style');
  style.textContent = STYLE;
  samples.innerHTML = `<div class="warm-samples">${LAYERS}<div class="sheet">${PAINT}</div><div class="sheet">${DRAWN}</div></div><div class="warm-samples warm-samples--alone">${ALONE}</div>${GLASS}${PLAIN_GLASS}${CURSOR}`;
  const { stage, move } = rehearsal();
  const ink = samples.querySelector('canvas').getContext('2d');
  if (ink) { ink.fillStyle = '#a20'; ink.fillRect(0, 0, 200, 200); }
  try {
    document.head.appendChild(style);
    document.body.appendChild(samples);
    document.body.appendChild(stage);
    await built(MAX_MS, (t) => move(Math.min(1, 0.02 + (t % 300) / 280)));
    try { localStorage.setItem(SEEN_KEY, `${version}@${Date.now()}`); } catch { /* private mode */ }
  } finally {
    samples.remove();
    stage.remove();
    style.remove();
  }
}
