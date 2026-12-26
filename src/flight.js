// A card opens into its project's banner, and the banner closes into its card: one frame that moves and grows, and in it the picture
// both show, moving as one thing (projectArt.js has where the one lies in the other). The words of the card's title fly to the page's
// heading. Each project adds something of its own (flightScenes.js).
//
// It all happens on a stage over the page, and only by transforms and opacity: the frame is two boxes that clip what is in them, each
// moved, with what they hold moved back, so nothing is laid out or painted on the way. The real page lies ready underneath, and at the
// end the stage goes: the same picture in the same place.
import { gsap } from 'gsap';
import { artOf, covering } from './projectArt.js';
import { SCENES } from './flightScenes.js';
import { pressOf } from './cardPress.js';

export const TAKES = 0.9; // s
const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** The curve of everything that travels: off at once, a long settling. */
const glide = gsap.parseEase('power3.inOut'), settle = gsap.parseEase('power3.out');
const GLIDE = (x) => 0.62 * glide(x) + 0.38 * settle(x);
export const mix = (a, b, t) => a + (b - a) * t;
export const element = (className, parent) => { const e = document.createElement('div'); e.className = className; parent?.appendChild(e); return e; };
const box = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height });

/** The words of a title and where each stands on the screen. */
function wordsOf(title) {
  const found = [], walk = document.createTreeWalker(title, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.data.matchAll(/\S+/g)) {
    range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
    found.push({ text: m[0], rect: range.getBoundingClientRect(), style: getComputedStyle(n.parentElement) });
  }
  return found;
}

/** A word on the stage, set as it is in the page's heading: fly(v) puts it v of the way from the card's to that. */
function word(parent, from, to) {
  const e = element('flight__word', parent), s = to.style;
  e.textContent = to.text;
  Object.assign(e.style, { fontFamily: s.fontFamily, fontWeight: s.fontWeight, fontSize: s.fontSize, letterSpacing: s.letterSpacing, textTransform: s.textTransform });
  const range = document.createRange();
  range.selectNodeContents(e);
  const own = range.getBoundingClientRect(), stage = parent.getBoundingClientRect(), dx = own.left - stage.left, dy = own.top - stage.top;
  const k = from.rect.height / to.rect.height;
  return {
    e, from: from.style.color, to: s.color,
    fly(v) { const z = mix(k, 1, v); e.style.transform = `translate3d(${mix(from.rect.left, to.rect.left, v) - dx * z}px, ${mix(from.rect.top, to.rect.top, v) - dy * z}px, 0) scale(${z})`; },
  };
}

/** The part of a card that shows its picture, and its title, as this window shows them. */
function readCard(link, art) {
  const phone = link.querySelector('.work-card-mobile'), narrow = !!phone && getComputedStyle(phone).display !== 'none';
  const frame = box((link.querySelector('.work-card') || link).getBoundingClientRect());
  const title = link.querySelector(narrow ? '.work-card-mobile-title' : '.wc-title');
  const out = { link, narrow, frame, title, picture: null, src: null, drawn: null };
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
 * link: the card (on the home page, or the one at the end of a project's page: .pj-next), or null for a project opened from elsewhere.
 * hero, heading: the page's banner and h1, laid out, seen or not. key: the project's.
 * go(1): the card opens into the banner; go(-1): back. covered(): called once the page behind can't be seen (then it may be changed).
 */
export function createFlight({ link, hero, heading, key, place }) {
  const W = document.documentElement.clientWidth, H = window.innerHeight, art = artOf(key), scene = SCENES[key] || {};
  const stage = element('flight', document.body);
  stage.setAttribute('aria-hidden', 'true');
  const dark = element('flight__dark', stage), outer = element('flight__clip', stage), inner = element('flight__clip', outer), hold = element('flight__hold', inner), words = element('flight__words', stage);

  // ---- where from and where to
  const next = link?.matches('.pj-next'); // (a banner already: the next project's, at the end of a page)
  const heroBox = hero ? box(hero.getBoundingClientRect()) : { left: 0, top: 0, width: W, height: H };
  const to = { left: heroBox.left, top: Math.max(-heroBox.height, heroBox.top), width: heroBox.width, height: heroBox.height };
  const card = link && !next ? readCard(link, art) : null;
  const from = card ? card.frame : next ? box(link.getBoundingClientRect()) : { left: to.left, top: to.top + to.height * 0.5, width: to.width, height: 0 };
  if (place) { from.top += place; if (card?.picture) card.picture.y += place; } // (the home page will have moved by then)

  // The banner's picture on the page: px of the screen for each of its own, and where its left top is.
  const ctx = { W, H, stage, hold, words, from, to, card, next, art, key, hero, link, at: null, layers: [], place: place || 0 };
  if (art?.banner && hero) {
    const [bw, bh] = art.banner.size, img = hero.querySelector('img');
    const r = img ? box(img.getBoundingClientRect()) : heroBox, b = covering({ ...r, top: r.top - heroBox.top + to.top }, bw / bh);
    const end = { x: b.x, y: b.y, s: b.w / bw };
    let start;
    if (card?.picture) { const s = card.picture.w / art.card.w; start = { x: card.picture.x - art.card.x * s, y: card.picture.y - art.card.y * s, s }; }
    else if (next) start = { ...end, y: end.y + from.top - to.top };
    else start = { x: end.x - 0.04 * b.w, y: end.y - 0.04 * b.h, s: end.s * 1.08 };
    // What is followed on the way: the middle of what the card shows.
    const eye = card?.picture ? { x: art.card.x + art.card.w / 2, y: art.card.y + art.card.w / art.card.ratio / 2 } : { x: bw / 2, y: bh / 2 };
    ctx.world = (v) => {
      const s = Math.exp(mix(Math.log(start.s), Math.log(end.s), v));
      return { s, x: mix(start.x + eye.x * start.s, end.x + eye.x * end.s, v) - eye.x * s, y: mix(start.y + eye.y * start.s, end.y + eye.y * end.s, v) - eye.y * s };
    };
    ctx.start = start; ctx.end = end;
  }
  /** Adds a picture lying in the banner at x, y, w wide (its own px), laid out `size` px wide on the screen, so it is sharp there. */
  ctx.lay = (e, { x = 0, y = 0, w, size, parent = hold, v = (now) => now.travel, flip = false }) => {
    e.classList.add('flight__layer');
    parent.appendChild(e);
    const layer = { e, put(now) { const o = ctx.world(v(now)), k = o.s * w / size; e.style.transform = `translate3d(${o.x + x * o.s}px, ${o.y + y * o.s}px, 0) scale(${k}, ${flip ? -k : k})`; } };
    ctx.layers.push(layer);
    return layer;
  };
  ctx.picture = (src, w, ratio, size) => { const i = new Image(); i.alt = ''; i.decoding = 'sync'; i.src = src; i.style.width = `${size}px`; i.style.height = `${size / ratio}px`; return i; };

  // ---- what is on the stage: the banner's picture, the card's over it (what little of it the banner lacks), the card's words and shade
  const fades = [];
  if (art?.until) hold.style.background = `linear-gradient(90deg, ${art.until})`;
  if (scene.build) scene.build(ctx);
  else if (ctx.world) ctx.standard = standard(ctx, fades);
  if (ctx.world && scene.over) scene.over(ctx);
  // The grain: it goes with the frame's corner, so speck for speck it is the card's at one end and the banner's at the other, and
  // nothing stirs as the stage comes or goes.
  // The flat grey under it goes over from the card's to the banner's: phones' cards have none, and took a step lighter as they were tapped.
  const wash = art?.hero ? element('flight__wash', hold).style : null, tile = wash || card ? element('flight__grain', hold) : null, grain = tile?.style;
  if (tile && !wash) hold.prepend(tile); // (Nexus: on the red, under its picture. Its article has none, so it goes on the way)
  const own = card ? link.querySelector(card.narrow ? '.work-card-mobile-banner' : '.work-card') : null, washTo = art?.wash || 0;
  const washFrom = own ? +getComputedStyle(own, card.narrow ? '::after' : '::before').getPropertyValue('--wash') || 0 : washTo;
  let shell = null;
  if (card || next) {
    // The card itself, without its picture and its title: its shade, its grain, the lines under the title.
    shell = element('flight__card', inner);
    const nest = card ? element('work-cards', shell) : shell, row = card && link.closest('.work-card-row') ? element('work-card-row', nest) : nest, copy = link.cloneNode(true);
    copy.querySelectorAll('.wc-art, .work-card-background, .work-card-nexus-demo, .work-card-nexus-mobile-demo, .pj-next__art, template').forEach((e) => e.remove());
    copy.querySelectorAll('.work-card-mobile-banner').forEach((e) => { e.style.background = 'none'; e.replaceChildren(); });
    copy.querySelectorAll('.wc-title, .work-card-mobile-title').forEach((e) => { e.style.visibility = 'hidden'; });
    copy.removeAttribute('href'); copy.inert = true;
    row.appendChild(copy);
    Object.assign(shell.style, { width: `${from.width}px`, height: `${from.height}px` });
  }

  // ---- the title
  let flying = [], leaving = [];
  const title = card ? card.title : next ? link.querySelector('.pj-next__title') : null;
  if (title) {
    const a = wordsOf(title), b = heading ? wordsOf(heading) : [];
    if (place) a.forEach((w) => { w.rect = { left: w.rect.left, top: w.rect.top + place, height: w.rect.height }; });
    if (heading && a.length === b.length && b.every((w) => w.rect.height > 0)) flying = a.map((w, i) => word(words, w, b[i]));
    else leaving = a.map((w) => word(words, w, w));
  }
  leaving.forEach((w) => { w.fly(0); w.e.style.color = w.from; });

  // ---- each frame
  let q = 0, dir = 1;
  const now = { travel: 0, open: 0, at: null, q: 0, dir: 1 };
  // How far something is that goes from q = a to b, forward or back.
  now.at = (a = 0, b = 1, ease = GLIDE) => { const r = ease(clamp01((q - a) / (b - a))); return dir > 0 ? r : 1 - r; };
  function put() {
    now.q = q; now.dir = dir;
    now.travel = now.at(0, 0.97); now.open = now.at(0.03, 1);
    const v = now.open, l = mix(from.left, to.left, v), t = mix(from.top, to.top, v), r = mix(from.left + from.width, to.left + to.width, v), b = mix(from.top + from.height, to.top + to.height, v);
    outer.style.transform = `translate3d(${l}px, ${t}px, 0)`;
    inner.style.transform = `translate3d(${r - W - l}px, ${b - H - t}px, 0)`;
    hold.style.transform = `translate3d(${W - r}px, ${H - b}px, 0)`;
    if (shell) { shell.style.transform = `translate3d(${W - r + from.left}px, ${H - b + from.top}px, 0)`; shell.style.opacity = 1 - now.at(dir > 0 ? 0 : 0.6, dir > 0 ? 0.2 : 0.96, clamp01); }
    if (grain) { grain.transform = `translate3d(${l}px, ${t}px, 0)`; if (wash) wash.opacity = mix(washFrom, washTo, now.travel); else grain.opacity = `calc(var(--grain-much) * ${1 - now.travel})`; }
    for (const layer of ctx.layers) layer.put(now);
    for (const f of fades) f(now);
    scene.frame?.(ctx, now);
    const words = now.at(0.03, 0.94); // (together: one just behind the other, they ran into each other)
    flying.forEach((w) => w.fly(words));
    leaving.forEach((w, i) => { const out = now.at(0.02 * i, 0.3 + 0.02 * i, clamp01); w.e.style.opacity = 1 - out; });
  }

  return {
    stage, ctx,
    /** The pictures ready to be shown (they nearly always are). */
    ready: () => Promise.race([Promise.all([...stage.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {}))), new Promise((r) => setTimeout(r, 160))]),
    async go(way, { covered, landing } = {}) {
      dir = way; q = 0;
      const back = dir < 0, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) { outer.remove(); words.remove(); }
      dark.style.opacity = back ? 1 : 0;
      flying.forEach((w) => { w.e.style.color = back ? w.to : w.from; });
      if (!reduced) put();
      if (back || reduced) {
        // Over the page being left: its banner is where the stage has it, so only the rest of it fades.
        stage.style.opacity = 0;
        dark.style.opacity = 1;
        stage.classList.add('is-on');
        await new Promise((done) => gsap.to(stage, { opacity: 1, duration: 0.16, ease: 'none', onComplete: done }));
        if (back && link) link.classList.add('is-flying');
        covered?.();
        await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))); // (what changed is laid out and painted first)
        if (reduced) { landing?.(); return; }
      } else {
        const press = link ? pressOf(link) : 0;
        if (press > 0.01) { const e = element('flight__press', inner); fades.push(() => { const dim = press * (1 - now.at(0, 0.26, clamp01)); e.style.opacity = dim; words.style.opacity = 1 - dim; }); put(); }
        stage.classList.add('is-on');
        if (link) link.classList.add('is-flying');
      }
      requestAnimationFrame(() => flying.forEach((w) => { w.e.style.color = back ? w.from : w.to; }));
      const p = { q: 0 };
      let told = back, landed = false;
      await new Promise((done) => gsap.to(p, {
        q: 1, duration: TAKES, ease: 'none', onComplete: done,
        onUpdate() {
          q = p.q;
          // (The page behind goes dark first, and comes back late: so what changes under the stage isn't seen.)
          dark.style.opacity = back ? 1 - clamp01((q - 0.1) / 0.6) : clamp01(q / 0.42);
          if (!told && q >= 0.44) { told = true; covered?.(); }
          // (From here on the page itself is the dark around the frame, and its words come in while that still opens.)
          if (!landed && q >= 0.64) { landed = true; landing?.(); if (!back && hero) dark.remove(); }
          put();
        },
      }));
      if (!told) covered?.();
      if (!landed) landing?.();
    },
    /** The page isn't there yet (Nexus, whose page isn't known before): the shape of its headline, in its place. */
    wait() {
      const lines = element('flight__lines', stage);
      for (let i = 0; i < 4; i++) element('sk', lines);
      requestAnimationFrame(() => lines.classList.add('is-on'));
    },
    settle: () => scene.settle?.(ctx, gsap),
    /** The page can be used from here on; what flew stands in it now (coverDemo in projectRouter.js). */
    letThrough(article) {
      stage.style.pointerEvents = 'none';
      article?.addEventListener('scroll', () => { if (ctx.shot) ctx.shot.style.translate = `0 ${-article.scrollY}px`; }, { passive: true });
    },
    /** Whether the page's heading is made of the words that flew. */
    get flown() { return flying.length > 0 && stage.contains(words); },
    /** The stage goes. */
    async leave(takes = 0.16) {
      stage.style.pointerEvents = 'none';
      if (takes) await new Promise((done) => gsap.to(stage, { opacity: 0, duration: takes, ease: 'power1.inOut', onComplete: done }));
      scene.end?.(ctx);
      stage.remove();
      link?.classList.remove('is-flying');
    },
  };
}

/** The banner's picture and the card's, one over the other, moving as one. */
function standard(ctx, fades) {
  const { art, card, end, start } = ctx, [bw, bh] = art.banner.size;
  // (Laid out at the larger of the sizes it is shown at, so it is never stretched beyond that.)
  const big = Math.max(start.s, end.s);
  const banner = ctx.lay(ctx.picture(art.banner.src, bw, bw / bh, bw * big), { w: bw, size: bw * big });
  // (Where the card shows a little more than the banner has, above or below: the banner's picture again, mirrored at its edge.)
  if (art.until) for (const y of [0, 2 * bh]) ctx.lay(ctx.picture(art.banner.src, bw, bw / bh, bw * big), { y, w: bw, size: bw * big, flip: true });
  let over = null;
  if (card?.drawn) {
    const copy = card.drawn.cloneNode(true), size = card.picture.w;
    Object.assign(copy.style, { inset: 'auto', left: 0, top: 0, width: `${size}px`, height: `${size / art.card.ratio}px` });
    over = ctx.lay(copy, { ...art.card, size });
  } else if (card?.src) over = ctx.lay(ctx.picture(card.src, art.card.w, art.card.ratio, card.picture.w), { ...art.card, size: card.picture.w });
  const [a, b] = SCENES[ctx.key]?.cardFades || [0.04, 0.5];
  if (over) fades.push((now) => { over.e.style.opacity = 1 - (now.dir > 0 ? now.at(a, b, clamp01) : now.at(1 - b, 1 - a, clamp01)); });
  return { banner, over };
}
