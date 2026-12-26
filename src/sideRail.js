// The side strips from the Nexus case study, shared by the home page and the project pages:
// a vertical label and hairline on the left, a scroll-progress hairline and a column of section dots on the right.
// On the dark pages the lines and rings are white/grey; the active dot stays red.
//
// One rail per document. Its "context" says what it follows: the home page's smooth scroll, the project
// overlay's scroller, or a directly opened project page's window scroll.

const SMALL = '(max-width: 900px)';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

let rail = null;

function build() {
  const root = el('div', 'site-rail');
  root.setAttribute('aria-hidden', 'false');
  const lineL = el('div', 'site-rail__line site-rail__line--l');
  const label = el('div', 'site-rail__label');
  label.setAttribute('aria-hidden', 'true');
  const lineR = el('div', 'site-rail__line site-rail__line--r');
  const progress = el('div', 'site-rail__progress');
  lineR.appendChild(progress);
  const dots = el('nav', 'site-rail__dots');
  dots.setAttribute('aria-label', 'Sections');
  root.append(lineL, label, lineR, dots);
  document.body.appendChild(root);
  return { root, label, progress, dots };
}

/**
 * ctx: {
 *   label: string,
 *   items: { label: string, el: Element }[],
 *   getScroll(): number, getMax(): number,
 *   topOf(el): number,            // element's top in the scroller's coordinates
 *   placeOf?(el): number,         // where the page goes for its dot, if not there
 *   scrollTo(y): void,
 *   observe?: Element,            // re-measure when this element resizes
 * }
 */
export function setRailContext(ctx, { delay = 0 } = {}) {
  if (!rail) {
    rail = { ...build(), ctx: null, tops: [], active: -1, raf: 0, ro: null, buttons: [], held: false, revealTimer: 0 };
    window.addEventListener('resize', () => measure(), { passive: true });
  }
  rail.ctx = ctx;
  rail.root.classList.toggle('is-off', !ctx);
  if (!ctx) { stop(); return; }

  rail.label.textContent = ctx.label;
  rail.dots.textContent = '';
  rail.buttons = ctx.items.map((item, i) => {
    const b = el('button', 'site-rail__item');
    b.type = 'button';
    b.setAttribute('aria-label', item.label);
    b.style.setProperty('--i', String(i));
    b.append(el('span', 'site-rail__halo'), el('span', 'site-rail__dot'), el('span', 'site-rail__tip', item.label));
    b.addEventListener('click', () => {
      const top = rail.tops[i];
      if (typeof top === 'number') ctx.scrollTo(Math.max(0, ctx.placeOf ? ctx.placeOf(item.el) : top));
    });
    rail.dots.appendChild(b);
    return b;
  });
  // The dots are built after the cursor wired the page: give them its hover (the shape and magnet).
  window.__refreshCursorTargets?.(rail.dots);
  rail.active = -1;
  rail.y = NaN;

  if (rail.ro) rail.ro.disconnect();
  rail.ro = null;
  if (ctx.observe && 'ResizeObserver' in window) {
    rail.ro = new ResizeObserver(() => measure());
    rail.ro.observe(ctx.observe);
  }
  requestAnimationFrame(() => { measure(); start(); });
  reveal(delay);
}

// ---------- Fading in ----------
// Each time the strips take a new page they come in again: the hairlines draw down, then the label and the
// dots (one after another) fade in. CSS does the motion (.site-rail.is-shown); this only restarts it.

function reveal(delay = 0) {
  clearTimeout(rail.revealTimer);
  const root = rail.root;
  root.classList.add('is-resetting');
  root.classList.remove('is-shown');
  void root.offsetWidth; // commit the hidden state without animating to it
  root.classList.remove('is-resetting');
  if (rail.held) return;
  rail.revealTimer = setTimeout(() => requestAnimationFrame(() => root.classList.add('is-shown')), delay);
}

/** Keep the strips hidden (the home page's intro reveals them with the rest of the navigation). */
export function holdRail() {
  if (!rail) return;
  rail.held = true;
  reveal();
}

/** Let the strips in, now or after `delay` ms. */
export function releaseRail(delay = 0) {
  if (!rail || !rail.held) return;
  rail.held = false;
  if (rail.ctx) reveal(delay);
}

if (typeof window !== 'undefined') window.__siteRail = { hold: holdRail, release: releaseRail };

function measure() {
  if (!rail || !rail.ctx) return;
  rail.tops = rail.ctx.items.map((it) => (it.el && it.el.isConnected ? rail.ctx.topOf(it.el) : null));
  rail.max = Math.max(1, rail.ctx.getMax());
  rail.y = NaN; // drawn again on the next frame
  // Gaps in the hairlines behind the label and the dots, so they read as cut-outs on any background.
  rail.root.style.setProperty('--rail-label-h', `${rail.label.offsetHeight}px`);
  rail.root.style.setProperty('--rail-dots-h', `${rail.dots.offsetHeight}px`);
}

function frame() {
  rail.raf = requestAnimationFrame(frame);
  const ctx = rail.ctx;
  if (!ctx || document.hidden) return;
  const y = ctx.getScroll();
  // At rest there is nothing to move. (The length is measured with the sections' places, not here: read from layout
  // every frame, among other scripts' changes, it made the browser lay the page out again mid-frame.)
  if (y === rail.y && rail.max === rail.yMax) return;
  rail.y = y; rail.yMax = rail.max;
  rail.progress.style.transform = `scaleY(${Math.min(1, Math.max(0, y / (rail.max || 1)))})`;
  const line = y + window.innerHeight * 0.4;
  let active = 0;
  rail.tops.forEach((t, i) => { if (typeof t === 'number' && t <= line) active = i; });
  if (active !== rail.active) {
    rail.active = active;
    rail.buttons.forEach((b, i) => b.classList.toggle('is-active', i === active));
  }
}

function start() {
  if (!rail || rail.raf || matchMedia(SMALL).matches) return;
  rail.raf = requestAnimationFrame(frame);
}

function stop() {
  if (rail && rail.raf) cancelAnimationFrame(rail.raf);
  if (rail) rail.raf = 0;
}

if (typeof window !== 'undefined') {
  matchMedia(SMALL).addEventListener?.('change', (e) => (e.matches ? stop() : start()));
}

/** The rail's element (for startup reveals); null before the first context. */
export function railElement() {
  return rail ? rail.root : null;
}

// ---------- Contexts ----------

/** Top of an element in document coordinates, ignoring transforms (the home page scrolls a transformed #content). */
export function docOffsetTop(node) {
  let y = 0;
  for (let n = node; n; n = n.offsetParent) y += n.offsetTop || 0;
  return y;
}

/** A project page's sections: its title, then each h2. */
export function projectItems(root) {
  const items = [];
  const title = root.querySelector('.pd-type-h1');
  if (title) items.push({ label: 'Introduction', el: title });
  root.querySelectorAll('.pd-type-h2').forEach((h) => {
    const t = (h.textContent || '').trim();
    if (t) items.push({ label: t.length > 34 ? `${t.slice(0, 32)}…` : t, el: h });
  });
  return items;
}

/** Rail context for a scrolling element (the project overlay). */
export function scrollerContext(scroller, label, items) {
  return {
    label,
    items,
    observe: scroller.firstElementChild || scroller,
    getScroll: () => scroller.scrollTop,
    getMax: () => scroller.scrollHeight - scroller.clientHeight,
    topOf: (n) => n.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop,
    scrollTo: (y) => scroller.scrollTo({ top: y, behavior: 'smooth' }),
  };
}

/** Rail context for a page scrolled by the window. */
export function windowContext(label, items) {
  return {
    label,
    items,
    observe: document.body,
    getScroll: () => window.scrollY,
    getMax: () => document.documentElement.scrollHeight - window.innerHeight,
    topOf: (n) => n.getBoundingClientRect().top + window.scrollY,
    scrollTo: (y) => window.scrollTo({ top: y, behavior: 'smooth' }),
  };
}
