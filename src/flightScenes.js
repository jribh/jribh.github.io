// The two projects whose card and banner aren't one picture (flight.js has the others). They go by the same one movement.
//   build(ctx)            puts the pictures on the stage
//   frame(ctx, v, frame)  each frame: v of the way from the card to the banner, frame: where the frame is by then { top, height }
//   end(ctx)              the stage is about to go
import { element, mix } from './flight.js';
import { covering } from './projectArt.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const seen = (list) => [...list].find((e) => e.getClientRects().length);

export const SCENES = {
  // One scene, laid out twice, so it goes in its parts, always in this order: the sky with its waves along the frame's edges (the card's
  // fades over into the banner's), the rocket, and the planets, which lie before the rocket's trail. These two are the same drawings in
  // both, so each is one picture that goes straight from the one place to the other.
  spacetime: {
    build(ctx) {
      const { hero, hold, link, next, from, to, place, back } = ctx, card = !!link && !next, SKY = '.spacetime-wave-track, .spacetime-stars-track';
      const source = link && seen(link.querySelectorAll('.work-card-background, .work-card-mobile-banner, .pj-next__art'));
      hold.style.background = '#000c50';
      // (The page's own rockets float: the one we are going to is taken at rest, and starts from there: end().)
      const rockets = { from: link && seen(link.querySelectorAll('.spacetime-rocket')), to: seen(hero.querySelectorAll('.spacetime-rocket')) };
      ctx.rests = back ? rockets.from : rockets.to;
      ctx.skies = []; ctx.pairs = []; ctx.parts = [];
      if (!rockets.to) return; // (a skeleton without its scene)
      const tall = Math.max(from.height, to.height) + 2;
      const sky = (of, size, fades) => {
        const e = of.cloneNode(true), nest = fades ? element('flight__sky', hold) : hold;
        if (fades) nest.id = 'work-card-spacetime'; // (what the card's parts have their styles by)
        e.querySelectorAll('.spacetime-rocket, .spacetime-planets').forEach((x) => x.remove());
        e.classList.remove('work-card-mobile-banner');
        if (!fades) e.classList.add('flight__sky');
        Object.assign(e.style, { position: 'absolute', inset: 'auto', left: 0, top: 0, width: `${size.width}px`, height: `${size.height}px`, margin: 0, transition: 'none', overflow: 'visible', visibility: 'visible', zIndex: 'auto', background: '#000c50' });
        nest.appendChild(e);
        e.querySelectorAll('.spacetime-wave-svgs').forEach((x) => { x.style.height = `${tall}px`; x.style.bottom = 'auto'; }); // (the stars go by their box's height: made taller, they stood elsewhere than on the page)
        // (Its waves drift on from where they are.)
        const real = of.querySelectorAll(SKY);
        e.querySelectorAll(SKY).forEach((x, i) => { const a = real[i]?.getAnimations()[0], b = x.getAnimations()[0]; if (a && b) { b.currentTime = a.currentTime; ctx.pairs.push([real[i], x]); } });
        ctx.skies.push({ e, fades: fades && nest, low: [...e.querySelectorAll('.spacetime-wave-layer--bottom')] });
      };
      sky(hero, to, false);
      if (card && source) sky(source, from, true);
      ctx.tall = tall;
      // A drawing, where it lies in the card and in the banner: { x, y, w, h } from the frame's corner.
      const at = (e, o, off = 0) => { const r = e.getBoundingClientRect(); return { ...covering({ left: r.left - o.left, top: r.top + off - o.top, width: r.width, height: r.height }, e.naturalWidth / e.naturalHeight || r.width / r.height) }; };
      const part = (picture, a, b) => {
        const e = new Image();
        e.alt = '';
        e.src = picture.currentSrc || picture.src;
        e.className = 'flight__loose';
        Object.assign(e.style, { width: `${b.w}px`, height: `${b.h}px` });
        hold.appendChild(e);
        ctx.parts.push({ e, a: a || b, b });
      };
      const home = hero.getBoundingClientRect(), planets = [link && seen(link.querySelectorAll('.spacetime-planets')), seen(hero.querySelectorAll('.spacetime-planets'))];
      if (ctx.rests) ctx.rests.style.animation = 'none';
      part(rockets.to, rockets.from && at(rockets.from, from, place), at(rockets.to, home));
      if (planets[1]) part(planets[1], planets[0] && at(planets[0], from, place), at(planets[1], home));
    },
    frame(ctx, v, { top, height }) {
      const { from, to, next } = ctx, left = mix(from.left, to.left, v);
      for (const { e, fades, low } of ctx.skies) {
        e.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        // (translate: they have a transform of their own.) The next project's banner is cut off below, not made lower.
        for (const l of low) l.style.translate = `0 ${(next ? to.height : height) - ctx.tall}px`;
        if (fades) fades.style.opacity = 1 - clamp01(v / 0.6);
      }
      for (const { e, a, b } of ctx.parts) e.style.transform = `translate3d(${left + mix(a.x, b.x, v)}px, ${top + mix(a.y, b.y, v)}px, 0) scale(${mix(a.w, b.w, v) / b.w}, ${mix(a.h, b.h, v) / b.h})`;
    },
    end(ctx) {
      for (const [real, copy] of ctx.pairs) { const a = real.getAnimations()[0], b = copy.getAnimations()[0]; if (a && b) a.currentTime = b.currentTime; }
      if (ctx.rests) ctx.rests.style.animation = '';
    },
  },

  // The card's red floods the screen, its screenshot goes to where the working demo stands in the article, and the article's headline
  // comes in above it. The article itself is only started once that has landed (projectRouter.js), so all of this is laid out here, just
  // as the article does it at the top of its page (case-studies/nexus, article.css, "00 Hero").
  nexus: {
    build(ctx) {
      const { hold, stage, back, link, card, to, place } = ctx, w = to.width, h = to.height, up = -to.top, within = (lo, x, hi) => Math.min(hi, Math.max(lo, x));
      hold.style.background = '#D8132A';
      const pad = within(40, 0.07 * h, 88), type = w <= 600 ? Math.min(48, (w - 48) / 8.4) : within(48, Math.min(0.084 * w, 0.14 * h), 150), gap = within(20, 0.03 * h, 32);
      ctx.set = { pad, type, gap };
      // The demo's frame, and how far it has risen into place by the top of the page (its scroll animation there, "rise").
      const wide = Math.min(1120, w - 2 * (w <= 600 ? 22 : within(72, 0.08 * w, 120))), high = 0.625 * wide, top = pad + 98.8 + 4 * type + gap + 18 + within(32, 0.05 * h, 60);
      const p = clamp01((h - top - up) / (0.45 * (h + high))), k = 0.93 + 0.07 * p;
      ctx.goal = { x: (w - wide * k) / 2 + k, y: top + 0.06 * high * (1 - p) + k, w: (wide - 2) * k };
      // Below the red the article's paper begins, on screens tall enough to show it (phones, tablets held upright): it comes up from the
      // frame's foot as that opens. Left out, the lower part of the screen turned from red to white all at once, when the article came.
      const line = top + high - 0.27 * wide - 10, foot = to.top + h;
      if (line < foot - 1) {
        const paper = ctx.paper = element('flight__paper', hold), ground = element('', paper);
        paper.style.height = `${foot - line}px`;
        Object.assign(ground.style, { top: `${to.top - line}px`, width: `${w}px`, height: `${h}px` }); // (its shading is the whole screen's)
        ctx.line = line;
      }
      // The article's "All projects", in its place: on a slow line this is the page for a while, and there has to be a way back.
      if (!back) {
        const a = document.createElement('a');
        a.className = 'pj-btn flight__all';
        a.href = './';
        a.dataset.allProjects = '';
        a.innerHTML = '<span class="pj-btn__arrow" aria-hidden="true">&larr;</span>All projects';
        stage.appendChild(a);
      }
      const shot = link && seen(link.querySelectorAll('.work-card-nexus-demo, .work-card-nexus-mobile-demo'));
      if (!shot || !card) return;
      const r = shot.getBoundingClientRect(), size = Math.max(r.width, ctx.goal.w);
      ctx.shot = new Image();
      ctx.shot.alt = '';
      ctx.shot.src = shot.currentSrc || shot.src;
      ctx.shot.className = 'flight__layer';
      Object.assign(ctx.shot.style, { width: `${size}px`, height: `${size * r.height / r.width}px` });
      hold.appendChild(ctx.shot);
      Object.assign(ctx, { size, start: { x: r.left, y: r.top + place, w: r.width } });
    },
    /** doc: the article's page. still: the article is on the screen (on the way back), scrolled by `scrolled`. */
    headline(ctx, doc, { still = false, scrolled = 0 } = {}) {
      const mark = doc.querySelector('.hero-inner svg'), lines = doc.querySelectorAll('.hero-title > span'), kicker = doc.querySelector('.hero .kicker');
      if (ctx.opening || !lines.length || !ctx.hold.isConnected) return;
      const o = ctx.opening = element('flight__opening');
      o.style.cssText = `--pad: ${ctx.set.pad}px; --type: ${ctx.set.type}px; --gap: ${ctx.set.gap}px`;
      if (mark) o.appendChild(document.importNode(mark, true));
      element('flight__kicker', o).textContent = kicker?.textContent || '';
      const title = element('flight__title', o);
      lines.forEach((l) => { element('', title).textContent = l.textContent; });
      const rule = element('flight__rule', o);
      rule.innerHTML = '<span>+</span><i></i><span>+</span>';
      if (scrolled) { for (const e of [o, ctx.paper]) if (e) e.style.translate = `0 ${-scrolled}px`; ctx.goal.y -= scrolled; }
      if (still) o.classList.add('is-on');
      ctx.hold.insertBefore(o, ctx.shot || null);
      if (!still) { o.getBoundingClientRect(); o.classList.add('is-on'); }
    },
    frame(ctx, v) {
      if (ctx.paper) ctx.paper.style.transform = `translate3d(0, ${mix(ctx.from.top + ctx.from.height, ctx.line, v)}px, 0)`;
      if (ctx.shot) { const a = ctx.start, b = ctx.goal; ctx.shot.style.transform = `translate3d(${mix(a.x, b.x, v)}px, ${mix(a.y, b.y, v)}px, 0) scale(${mix(a.w, b.w, v) / ctx.size})`; }
      if (ctx.back && v < 0.97) ctx.opening?.classList.remove('is-on');
    },
  },
};
