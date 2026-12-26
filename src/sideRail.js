// The side strips from the Nexus case study, shared by the home page and the project pages:
// a vertical label and hairline on the left, a scroll-progress hairline and a column of section dots on the right.
// On the dark pages the lines and rings are white/grey; the active dot stays red.
//
// Each page has strips of its own. Their "context" says what they follow: the home page's smooth scroll, the project overlay's
// scroller, or a directly opened project page's window scroll. As the page changes, the old ones fade out where they are and the new ones
// draw in, once, on the way (projectRouter.js): there are never two of them, and never the last page's. They are built and measured
// before the way begins, and move by transforms and opacity only (styles.css, "Side strips").

const small = matchMedia('(max-width: 900px)'); // (no strips there: none are built)
const GONE = 0.12; // s: the old ones' fade (styles.css, .site-rail.is-leaving)

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

let rail = null;   // the strips there are
let wanted = null; // what they follow, also while the window is too narrow for them
let held = false;  // (the home page's intro lets them in)

function build(ctx) {
  const root = el('div', `site-rail${ctx.home ? ' is-home' : ''}`);
  // (A line is a box that clips what is in it, sliding down from above the screen, with the line itself held still in it.)
  const lineL = el('div', 'site-rail__line site-rail__line--l');
  lineL.appendChild(el('div', 'site-rail__ink'));
  const label = el('div', 'site-rail__label', ctx.label);
  label.setAttribute('aria-hidden', 'true');
  const lineR = el('div', 'site-rail__line site-rail__line--r');
  const progress = el('div', 'site-rail__progress');
  lineR.appendChild(el('div', 'site-rail__ink')).appendChild(progress);
  const dots = el('nav', 'site-rail__dots');
  dots.setAttribute('aria-label', 'Sections');
  root.append(lineL, label, lineR, dots);
  return { root, label, progress, dots, ctx, tops: [], buttons: [], active: -1, raf: 0, ro: null };
}

function fillDots() {
  const mine = rail;
  mine.active = -1;
  mine.buttons = mine.ctx.items.map((item, i) => {
    const b = el('button', 'site-rail__item');
    b.type = 'button';
    b.setAttribute('aria-label', item.label);
    b.style.setProperty('--i', String(i));
    b.append(el('span', 'site-rail__halo'), el('span', 'site-rail__dot'), el('span', 'site-rail__tip', item.label));
    b.addEventListener('click', () => {
      const top = mine.tops[i], { ctx } = mine;
      if (typeof top === 'number') ctx.scrollTo(Math.max(0, ctx.placeOf ? ctx.placeOf(item.el) : top));
    });
    return b;
  });
  mine.dots.style.setProperty('--n', String(mine.buttons.length)); // (they come in within the same time, however many)
  mine.dots.replaceChildren(...mine.buttons);
  // The dots are built after the cursor wired the page: give them its hover (the shape and magnet).
  window.__refreshCursorTargets?.(mine.dots);
  mine.ro?.disconnect();
  mine.ro = null;
  const seen = [mine.ctx.observe?.()].flat().filter(Boolean);
  if (!seen.length || !('ResizeObserver' in window)) return;
  mine.ro = new ResizeObserver(() => { if (rail === mine) measure(); });
  for (const e of seen) mine.ro.observe(e);
}

/**
 * The strips of another page (null: none). The ones there are go.
 * ctx: {
 *   label: string,
 *   items: { label: string, el: Element }[],
 *   home?: boolean,               // the home page's: they take its modes' colours (the project pages stay dark)
 *   getScroll(): number, getMax(): number,
 *   topOf(el): number,            // element's top in the scroller's coordinates
 *   placeOf?(el): number,         // where the page goes for its dot, if not there
 *   scrollTo(y): void,
 *   observe?(): Element|Element[], // measured again when one of these resizes
 * }
 * delay: ms until they draw in. over: on the way between two pages: they lie over its stage (flight.js) until settleRail().
 * now: the old ones go without a fade.
 */
export function setRailContext(ctx, { delay = 0, over = false, now = false } = {}) {
  takeAway(now);
  wanted = ctx;
  if (!ctx || small.matches) return;
  const mine = rail = build(ctx);
  mine.root.classList.toggle('is-over', over);
  document.body.appendChild(mine.root);
  fillDots();
  requestAnimationFrame(() => {
    if (rail !== mine) return;
    measure();
    start();
    if (!held) show(delay);
  });
}

/** The page's sections, where they weren't known yet (its skeleton has none). */
export function setRailItems(items) {
  if (!wanted) return;
  const same = items.length === wanted.items.length && items.every((it, i) => it.el === wanted.items[i].el);
  wanted.items = items;
  if (!rail || same) return;
  rail.root.style.setProperty('--rail-wait', '0ms');
  fillDots();
  measure();
}

function takeAway(now) {
  if (!rail) return;
  const old = rail;
  rail = null;
  cancelAnimationFrame(old.raf);
  old.ro?.disconnect();
  if (now || !old.root.classList.contains('is-shown')) { old.root.remove(); return; }
  old.root.inert = true;
  old.root.classList.add('is-leaving');
  setTimeout(() => old.root.remove(), GONE * 1000 + 50);
}

/** The way is over: they lie in the page again. */
export function settleRail() {
  rail?.root.classList.remove('is-over');
}

// ---------- Drawing in ----------
// The hairlines draw down, and the label and the dots (one after another) come in with them. CSS does the motion (.site-rail.is-shown).

function show(delay = 0) {
  rail.root.style.setProperty('--rail-wait', `${delay}ms`);
  rail.root.classList.add('is-shown');
}

/** Keep the strips hidden (the home page's intro lets them in). */
export function holdRail() {
  held = true;
}

/** Let the strips in, now or after `delay` ms. */
export function releaseRail(delay = 0) {
  if (!held) return;
  held = false;
  if (rail) show(delay);
}

if (typeof window !== 'undefined') window.__siteRail = { hold: holdRail, release: releaseRail };

function measure() {
  if (!rail) return;
  const { ctx, root, label, dots } = rail;
  rail.tops = ctx.items.map((it) => (it.el && it.el.isConnected ? ctx.topOf(it.el) : null));
  rail.max = Math.max(1, ctx.getMax());
  rail.y = NaN; // drawn again on the next frame
  // Gaps in the hairlines behind the label and the dots, so they read as cut-outs on any background. (No dots, no gap.)
  const gaps = [label.offsetHeight, ctx.items.length ? dots.offsetHeight : -12];
  if (rail.gaps?.join() === gaps.join()) return;
  rail.gaps = gaps;
  root.style.setProperty('--rail-label-h', `${gaps[0]}px`);
  root.style.setProperty('--rail-dots-h', `${gaps[1]}px`);
}

function frame() {
  rail.raf = requestAnimationFrame(frame);
  if (document.hidden) return;
  const y = rail.ctx.getScroll();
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
  if (rail && !rail.raf) frame();
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', measure, { passive: true });
  document.fonts?.addEventListener?.('loadingdone', measure); // (the label's height)
  small.addEventListener?.('change', () => { if (wanted) setRailContext(wanted, { now: true }); });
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
    observe: () => [...scroller.children],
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
    observe: () => document.body,
    getScroll: () => window.scrollY,
    getMax: () => document.documentElement.scrollHeight - window.innerHeight,
    topOf: (n) => n.getBoundingClientRect().top + window.scrollY,
    scrollTo: (y) => window.scrollTo({ top: y, behavior: 'smooth' }),
  };
}
