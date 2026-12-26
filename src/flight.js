// A card opens into its project's banner, and the banner closes into its card: one frame that moves and grows, and in it the picture
// both show, moving as one thing (projectArt.js has where the one lies in the other). It is one movement on one curve: the frame, the
// picture's place and its size all go by it, so nothing runs ahead of the rest. Whatever else changes only fades.
//
// It all happens on a stage over the page, and only by transforms and opacity: the frame is two boxes that clip what is in them, each
// moved, with what they hold moved back, so nothing is laid out or painted on the way. The real page lies ready underneath, and at the
// end the stage goes: the same picture in the same place.
import { gsap } from 'gsap';
import { artOf, covering } from './projectArt.js';
import { SCENES } from './flightScenes.js';
import { screenBox } from './underBars.js';

export const TAKES = 0.5; // s
/** The curve: a spring let go, without a swing. Its speed rises once, at once, and falls away once. (Two curves mixed, as it was,
 *  set off, slowed down and set off again.) Half the way is done after a quarter of the time, nine tenths after half of it. */
const STIFF = 7.2, WHOLE = 1 - (1 + STIFF) * Math.exp(-STIFF);
const move = (x) => (1 - (1 + STIFF * x) * Math.exp(-STIFF * x)) / WHOLE;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const element = (className, parent) => { const e = document.createElement('div'); e.className = className; parent?.appendChild(e); return e; };
const box = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height });
/** An element's own colour, if it has one. */
const colourOf = (e) => { const c = e ? getComputedStyle(e).backgroundColor : ''; return /^(|transparent|rgba\(.*,\s*0\))$/.test(c) ? '' : c; };
const painted = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
const fade = (e, from, to, takes) => new Promise((done) => gsap.fromTo(e, { opacity: from }, { opacity: to, duration: takes, ease: 'power1.inOut', onComplete: done }));

/** Phones and tablets, going back: the page goes into the dark at once, and meanwhile the home page is made ready under it (under()), so
 *  the way back follows straight on. One after the other, as a computer does it, they stood in the dark for a sixth of a second. */
async function darken(stage, dark, under, gone) {
  dark.style.opacity = 0;
  stage.classList.add('is-on');
  dark.getBoundingClientRect();
  dark.style.transition = 'opacity 0.1s linear'; // (by the browser itself, which goes on while the page is busy)
  dark.style.opacity = 1;
  const down = new Promise((done) => setTimeout(done, 100));
  await painted();
  under();
  await down;
  gone();
  dark.style.transition = '';
}

/** From one page to another through the dark both have, so they never show through each other. under() makes the other one ready, gone()
 *  takes the first away. soft: on phones and tablets. */
export async function dip({ under, gone, soft }) {
  const stage = element('flight', document.body), dark = element('flight__dark', stage);
  if (soft) await darken(stage, dark, under, gone);
  else { stage.classList.add('is-on'); await fade(stage, 0, 1, 0.12); gone(); under(); await painted(); }
  await fade(stage, 1, 0, soft ? 0.24 : 0.2);
  stage.remove();
}

/** The part of a card that shows its picture, as this window shows it. */
function readCard(link, art) {
  const phone = link.querySelector('.work-card-mobile'), narrow = !!phone && getComputedStyle(phone).display !== 'none';
  const out = { link, narrow, frame: box((link.querySelector('.work-card') || link).getBoundingClientRect()), picture: null, src: null, drawn: null };
  if (!art?.card) return out;
  if (!narrow && art.card.drawn) {
    out.drawn = link.querySelector(art.card.drawn);
    if (out.drawn) out.picture = covering(box(out.drawn.getBoundingClientRect()), art.card.ratio);
    return out;
  }
  const el = link.querySelector(narrow ? '.work-card-mobile-banner' : '.work-card-background');
  if (!el) return out;
  const s = getComputedStyle(el), wide = /^([\d.]+)%/.exec(s.backgroundSize);
  out.picture = covering(box(el.getBoundingClientRect()), art.card.ratio, wide ? +wide[1] / 100 : 0);
  out.src = /url\("?([^")]+)"?\)/.exec(s.backgroundImage)?.[1] || null;
  return out;
}

/**
 * link: the card (on the home page, or the one at the end of a project's page: .pj-next). Without one, or with reduced motion, the
 * banner only fades in. hero: the page's banner, laid out, seen or not. key: the project's. place: how far the home page will have moved.
 * go(): the card opens into the banner, or, back, the banner closes into the card. covered(): called once the page behind can't be seen (then it may be changed);
 * going back, under() before it: the home page is made ready while the page still lies over it. soft: on phones and tablets, going back.
 */
export function createFlight({ link, hero, key, back = false, soft = false, place = 0 }) {
  const W = document.documentElement.clientWidth, whole = screenBox(), art = artOf(key), scene = SCENES[key] || {};
  const plain = !link || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = element('flight', document.body);
  const dark = element('flight__dark', stage), outer = element('flight__clip', stage), inner = element('flight__clip', outer), hold = element('flight__hold', inner);
  outer.setAttribute('aria-hidden', 'true');
  const H = outer.offsetHeight; // (the frame's lower edge is measured from the box that clips it)

  // ---- where from and where to
  const next = !!link?.matches('.pj-next'); // (a banner already: the next project's, at the end of a page)
  const heroBox = hero ? box(hero.getBoundingClientRect()) : { left: 0, top: whole.top, width: W, height: whole.height };
  const to = { left: heroBox.left, top: Math.max(-heroBox.height, heroBox.top), width: heroBox.width, height: heroBox.height };
  const card = link && !next ? readCard(link, art) : null;
  const from = card ? card.frame : next ? box(link.getBoundingClientRect()) : { ...to };
  if (place) { from.top += place; if (card?.picture) card.picture.y += place; }

  // The frame is solid, whatever is in it: its ground is the banner's own, or else the card's. (Axis's drawing is round, and the page
  // showed in its corners.) What a project has laid under its picture (projectArt.js, flightScenes.js) goes over that.
  hold.style.backgroundColor = colourOf(hero) || (card && colourOf(link.querySelector(card.narrow ? '.work-card-mobile-banner' : '.work-card'))) || '#0c0c0c';

  // The banner's picture on the page: px of the screen for each of its own, and where its left top is.
  const ctx = { stage, hold, from, to, card, next, art, key, hero, link, back, place };
  const layers = [], fades = [];
  if (art?.banner && hero) {
    const [bw, bh] = art.banner.size, c = art.card;
    const lies = (e, off) => { const r = box(e.getBoundingClientRect()), b = covering({ ...r, top: r.top + off }, bw / bh); return { x: b.x, y: b.y, sx: b.w / bw, sy: b.h / bh }; };
    const end = lies(hero.querySelector('img') || hero, to.top - heroBox.top);
    let start = end;
    if (card?.picture) { const p = card.picture, sx = p.w / c.w, sy = p.h / c.h; start = { x: p.x - c.x * sx, y: p.y - c.y * sy, sx, sy }; }
    else if (next) start = lies(link.querySelector('.pj-next__art img') || link, 0);
    // What is followed on the way: the middle of what the card shows (or eye: Enterprise's left side, which has to stay at the frame's).
    const eye = art.eye || (card?.picture ? [c.x + c.w / 2, c.y + c.h / 2] : [bw / 2, bh / 2]), grown = (a, b, v) => Math.exp(mix(Math.log(a), Math.log(b), v));
    const world = (v) => {
      const sx = grown(start.sx, end.sx, v), sy = grown(start.sy, end.sy, v);
      return { sx, sy, x: mix(start.x + eye[0] * start.sx, end.x + eye[0] * end.sx, v) - eye[0] * sx, y: mix(start.y + eye[1] * start.sy, end.y + eye[1] * end.sy, v) - eye[1] * sy };
    };
    /** Adds a picture lying in the banner at x, y, w wide and h high (its own px), laid out `size` px wide on the screen, so it is sharp there. */
    const lay = (e, { x = 0, y = 0, w, h, size, high, flip = false }) => {
      e.classList.add('flight__layer');
      hold.appendChild(e);
      layers.push((v) => { const o = world(v); e.style.transform = `translate3d(${o.x + x * o.sx}px, ${o.y + y * o.sy}px, 0) scale(${o.sx * w / size}, ${(flip ? -1 : 1) * o.sy * h / high})`; });
      return e;
    };
    const picture = (src, size, high) => { const i = new Image(); i.alt = ''; i.decoding = 'sync'; i.src = src; i.style.width = `${size}px`; i.style.height = `${high}px`; return i; };
    // The banner's picture (laid out at the larger of the sizes it is shown at, so it is never stretched beyond that), and, where the card
    // shows a little more than the banner has, above or below: the same again, mirrored at its edge (a pixel over it, or a hairline of light
    // showed between them).
    const size = bw * Math.max(start.sx, end.sx), high = size * bh / bw;
    hold.style.backgroundImage = art.until ? `linear-gradient(90deg, ${art.until})` : art.ground || '';
    lay(picture(art.banner.src, size, high), { w: bw, h: bh, size, high });
    if (art.until) for (const y of [1, 2 * bh - 1]) lay(picture(art.banner.src, size, high), { y, w: bw, h: bh, size, high, flip: true });
    // What stands elsewhere in the card than in the banner (projectArt.js, parts) is taken out of both, and goes by itself.
    const parts = (card?.picture && art.parts) || [], loose = parts.filter((p) => !p.ground);
    for (const { src, at } of parts.filter((p) => p.ground)) { const k = size / bw; lay(picture(src, at.w * k, at.h * k), { ...at, size: at.w * k, high: at.h * k }); }
    // The card's own over it, for what little of it the banner lacks.
    let over = null;
    if (card?.drawn) {
      over = card.drawn.cloneNode(true);
      for (const p of loose) over.querySelector(p.card.of)?.remove();
      Object.assign(over.style, { inset: 'auto', left: 0, top: 0, width: `${card.picture.w}px`, height: `${card.picture.h}px` });
    } else if (card?.src) over = picture(card.src, card.picture.w, card.picture.h);
    if (over) { lay(over, { x: c.x, y: c.y, w: c.w, h: c.h, size: card.picture.w, high: card.picture.h }); fades.push((v) => { over.style.opacity = 1 - clamp01((v - 0.04) / 0.5); }); }
    // Straight from the one place to the other, in the one movement, and never fading. Phones' cards don't have them: there they come in
    // from past the frame's edge as it opens.
    for (const { src, at, crop, card: there, from: side } of loose) {
      const b = { x: end.x + at.x * end.sx, y: end.y + at.y * end.sy, w: at.w * end.sx }, foot = from.top + from.height;
      let a = { x: side === 'right' ? from.left + from.width + 8 : b.x, y: side === 'foot' ? foot + 8 : b.y + foot - to.top - to.height, w: b.w };
      if (there) { const r = card.drawn.querySelector(there.of).getBoundingClientRect(), s = card.picture.w / card.drawn.viewBox.baseVal.width; a = { x: r.left + there.x * s, y: r.top + place + there.y * s, w: there.w * s }; }
      const wide = Math.max(a.w, b.w), k = wide / at.w, e = element('flight__layer flight__part', hold), [left, , whole] = crop || [0, at.w, at.w];
      const i = picture(src, whole * k, at.h * k);
      Object.assign(e.style, { width: `${wide}px`, height: `${at.h * k}px` });
      i.style.marginLeft = `${-left * k}px`;
      e.appendChild(i);
      layers.push((v) => { e.style.transform = `translate3d(${mix(a.x, b.x, v)}px, ${mix(a.y, b.y, v)}px, 0) scale(${mix(a.w, b.w, v) / wide})`; });
    }
  }
  scene.build?.(ctx);
  // The grain: it goes with the frame's corner, so speck for speck it is the card's at one end and the banner's at the other, and
  // nothing stirs as the stage comes or goes.
  // The flat grey under it goes over from the card's to the banner's: phones' cards have none, and took a step lighter as they were tapped.
  const wash = art?.hero ? element('flight__wash', hold).style : null, tile = wash || card ? element('flight__grain', hold) : null, grain = tile?.style;
  if (tile && !wash) hold.prepend(tile); // (Nexus: on the red, under its picture. Its article has none, so it goes on the way)
  const own = card ? link.querySelector(card.narrow ? '.work-card-mobile-banner' : '.work-card') : null, washTo = art?.wash || 0;
  const washFrom = own ? +getComputedStyle(own, card.narrow ? '::after' : '::before').getPropertyValue('--wash') || 0 : washTo;
  let shell = null;
  if (link) {
    // The card itself without its picture: its title, its shade. It fades as the way begins.
    shell = element('flight__card', inner);
    const nest = card ? element('work-cards', shell) : shell, row = card && link.closest('.work-card-row') ? element('work-card-row', nest) : nest, copy = link.cloneNode(true);
    copy.querySelectorAll('.wc-art, .work-card-background, .work-card-nexus-demo, .work-card-nexus-mobile-demo, .pj-next__art, template').forEach((e) => e.remove());
    copy.querySelectorAll('.work-card-mobile-banner').forEach((e) => { e.style.background = 'none'; e.replaceChildren(); });
    copy.removeAttribute('href'); copy.inert = true;
    // (Part of it may lie under Safari's toolbar, which only its place on the page tells it.)
    if (next) { copy.style.height = '100%'; copy.querySelector('.pj-next__copy').style.bottom = getComputedStyle(link.querySelector('.pj-next__copy')).bottom; }
    row.appendChild(copy);
    Object.assign(shell.style, { width: `${from.width}px`, height: `${from.height}px` });
  }

  /** Everything where it is v of the way from the card (0) to the banner (1). */
  // (On phones the frame's edges keep to the screen's own dots, as the page's do: between two, a hairline of the picture showed under the
  // card's shade.)
  const dots = window.devicePixelRatio || 1, phone = card ? card.narrow : next && matchMedia('(width <= 768px)').matches, edge = phone ? (x) => Math.round(x * dots) / dots : (x) => x;
  function put(v) {
    const l = mix(from.left, to.left, v), t = edge(mix(from.top, to.top, v)), r = mix(from.left + from.width, to.left + to.width, v), b = edge(mix(from.top + from.height, to.top + to.height, v));
    outer.style.transform = `translate3d(${l}px, ${t}px, 0)`;
    inner.style.transform = `translate3d(${r - W - l}px, ${b - H - t}px, 0)`;
    hold.style.transform = `translate3d(${W - r}px, ${H - b}px, 0)`;
    // (The page behind is dark well before the frame arrives, and stays so until it is nearly back.)
    dark.style.opacity = clamp01(soft ? v : v / 0.6);
    // (On phones the title stands on a shade at the card's foot, so it goes with the frame's lower edge: hung from the upper one, the shade
    // slid against the card as that changed its height, and left a bright strip under it.)
    if (shell) { shell.style.transform = `translate3d(${W - r + l}px, ${H - b + (phone ? b - from.height : t)}px, 0)`; shell.style.opacity = 1 - clamp01(v / 0.35); }
    if (grain) { grain.transform = `translate3d(${l}px, ${t}px, 0)`; if (wash) wash.opacity = mix(washFrom, washTo, v); else grain.opacity = `calc(var(--grain-much) * ${1 - v})`; }
    for (const layer of layers) layer(v);
    for (const f of fades) f(v);
    scene.frame?.(ctx, v, { top: t, height: b - t });
  }
  /** The one movement. each(v): after each of its frames. */
  const run = (way, each) => new Promise((done) => {
    const p = { x: 0 };
    gsap.to(p, { x: 1, duration: TAKES, ease: 'none', onComplete: done, onUpdate() { const v = way > 0 ? move(p.x) : 1 - move(p.x); put(v); each?.(v); } });
  });

  return {
    stage, ctx,
    /** The pictures ready to be shown (they nearly always are). */
    ready: () => Promise.race([Promise.all([...stage.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {}))), new Promise((r) => setTimeout(r, 160))]),
    async go({ covered, under } = {}) {
      if (back && soft && !plain) {
        put(1);
        await darken(stage, dark, under, () => { link.classList.add('is-flying'); covered(); });
        await run(-1);
        return;
      }
      if (back || plain) {
        // Over the page being left: its banner is where the stage has it, so only the rest of it fades. (Without a way: into the banner.)
        put(1);
        stage.classList.add('is-on');
        await fade(stage, 0, 1, plain ? 0.24 : 0.08);
        if (link) link.classList.add('is-flying');
        covered?.();
        under?.();
        if (!back) { if (hero) dark.remove(); return; }
        await painted(); // (what changed)
        await run(-1);
        return;
      }
      put(0);
      stage.classList.add('is-on');
      link.classList.add('is-flying');
      await painted(); // (the first picture of it takes a moment longer than a frame, which the way would lose at its start)
      let told = false;
      // (From there on the page itself is the dark round the frame, and its words fade in while the last of the way is made.)
      await run(1, (v) => { if (!told && v >= 0.9) { told = true; covered?.(); if (hero) dark.remove(); } });
    },
    /** The page is a while in coming: the stage is it meanwhile, with the way back to all projects (Nexus). */
    wait: () => stage.classList.add('is-late'),
    /** Back the way it came, from where it landed: the page never arrived. */
    async undo({ covered }) {
      ctx.back = true;
      stage.classList.remove('is-late');
      covered();
      await painted();
      if (!plain) await run(-1);
      await this.leave(plain ? 0.2 : 0);
    },
    /** The page's own headline on the stage, where it isn't known as a page yet (Nexus). */
    headline: (doc, options) => scene.headline?.(ctx, doc, options),
    /** The page can be used from here on; what stands on the stage goes along with it if it is scrolled. */
    letThrough(article) {
      stage.style.pointerEvents = 'none';
      article?.addEventListener('scroll', () => { for (const e of [ctx.shot, ctx.opening, ctx.paper]) if (e) e.style.translate = `0 ${-article.scrollY}px`; }, { passive: true });
    },
    /** The stage goes. */
    async leave(takes = 0.1) {
      stage.style.pointerEvents = 'none';
      if (takes) await fade(stage, 1, 0, takes);
      scene.end?.(ctx);
      stage.remove();
      link?.classList.remove('is-flying');
    },
  };
}
