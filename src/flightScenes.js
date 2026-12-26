// What each project adds to its card's way into its banner (flight.js), out of what its picture shows. All of it moves and fades only.
//   build(ctx)       puts the pictures on the stage itself, where the card and the banner aren't one picture (Space and Time, Nexus)
//   over(ctx)        adds to them
//   frame(ctx, now)  each frame. now.at(a, b, ease): how far something is that goes from a to b of the way, forward or back; now.q
import { element, mix } from './flight.js';
import guardianPlate from './assets/guardian-plate.webp';
import guardianLeft from './assets/guardian-phone-1.webp';
import guardianMiddle from './assets/guardian-phone-2.webp';
import guardianRight from './assets/guardian-phone-3.webp';

const clamp01 = (x) => Math.min(1, Math.max(0, x)), linear = clamp01;
/** 0 to 1 and back to 0 over a..b. */
const swell = (q, a, b) => Math.sin(Math.PI * clamp01((q - a) / (b - a)));
/** A spot of light in the banner, of its own px: laid out small, drawn large (it is soft). */
function glow(ctx, className, x, y, w) {
  const e = element(className);
  e.style.width = e.style.height = '120px';
  ctx.lay(e, { x: x - w / 2, y: y - w / 2, w, size: 120 });
  return e;
}

export const SCENES = {
  // The phone's own violet light spreads over the page as it opens.
  'tata-neu': {
    over(ctx) { ctx.light = glow(ctx, 'flight__light flight__light--violet', 1700, 330, 2600); },
    frame(ctx, now) { ctx.light.style.opacity = 0.75 * swell(now.q, 0.02, 0.98); },
  },

  // The flower leans against the way it goes and sways upright, from its foot.
  'song-lyrics': {
    frame(ctx, now) {
      const { banner, over } = ctx.standard, away = Math.sign(ctx.end.x + 1511 * ctx.end.s - ctx.start.x - 1511 * ctx.start.s) || 1;
      const far = Math.min(1, now.q / 0.16) * (1 - now.q) ** 1.4, lean = -away * 3.4 * far * Math.cos(now.q * 7.2);
      for (const [layer, x, y, w, h] of [[banner, 0, 0, 3002, 700], [over, ctx.art.card.x, ctx.art.card.y, ctx.art.card.w, ctx.art.card.w / ctx.art.card.ratio]]) {
        if (!layer) continue;
        const k = parseFloat(layer.e.style.width) / w, fx = (1511 - x) * k, fy = Math.min(700 - y, h) * k;
        layer.e.style.transform += ` translate(${fx}px, ${fy}px) skewX(${lean}deg) translate(${-fx}px, ${-fy}px)`;
      }
    },
  },

  // Its neon sign comes on as the machine slides into place.
  'remote-touch': {
    over(ctx) { ctx.sign = glow(ctx, 'flight__light flight__light--neon', 1316, 394, 420); },
    frame(ctx, now) {
      const beats = [0, 0.95, 0.15, 0.8, 0.3, 1, 0.55, 0], t = clamp01((now.q - 0.52) / 0.48) * (beats.length - 1), i = Math.min(beats.length - 2, Math.floor(t));
      ctx.sign.style.opacity = now.dir > 0 ? mix(beats[i], beats[i + 1], t - i) : 0;
    },
  },

  // The three phones go one just after the other, the foremost first, and close up into their row.
  guardian: {
    cardFades: [0, 0.12],
    over(ctx) {
      const { banner } = ctx.standard, [bw] = ctx.art.banner.size, big = Math.max(ctx.start.s, ctx.end.s);
      banner.e.src = guardianPlate;
      const card = ctx.standard.over?.e;
      // (Going right, the right one is the foremost.)
      const right = ctx.end.x + 1281 * ctx.end.s > ctx.start.x + 1281 * ctx.start.s + 40, waits = right ? [0.12, 0.06, 0] : [0, 0.06, 0.12];
      for (const [i, [src, x, y, w, h]] of [[guardianLeft, 868, 146, 249, 532], [guardianMiddle, 1151, 90, 249, 532], [guardianRight, 1433, 146, 249, 532]].entries()) {
        const wait = waits[i];
        const e = ctx.picture(src, w, w / h, w * big);
        ctx.lay(e, { x, y, w, size: w * big, v: (now) => now.at(wait, 0.88 + wait) });
        if (card) card.parentNode.insertBefore(e, card); // (under the card's picture, which goes)
      }
    },
  },

  // Its rings run outward from the mark, one after another.
  axis: {
    over(ctx) {
      ctx.rings = [0, 1, 2].map(() => { const e = element('flight__ring', ctx.hold); e.style.width = e.style.height = '620px'; return e; });
    },
    frame(ctx, now) {
      const { s, x, y } = ctx.world(now.travel);
      ctx.rings.forEach((e, i) => {
        const p = clamp01((now.q - 0.1 - 0.15 * i) / 0.6), out = 1 - (1 - p) ** 2.2, w = 251 * mix(1, 6.4, out) * s;
        e.style.transform = `translate3d(${x + 1318 * s - w / 2}px, ${y + 1318 * s - w / 2}px, 0) scale(${w / 620})`;
        e.style.opacity = p > 0 && p < 1 ? 0.5 * (1 - p) ** 1.5 * Math.min(1, p * 8) : 0;
      });
    },
  },

  // The chart runs on, its bright dot in the lead.
  enterprise: {
    over(ctx) {
      const narrow = ctx.art.banner.size[0] < 2000, at = narrow ? [1006.5, 207.5] : [1107.5, 220.5];
      ctx.dot = glow(ctx, 'flight__light flight__light--lime', ...at, 260);
      ctx.ping = element('flight__ring flight__ring--round', ctx.hold);
      ctx.ping.style.width = ctx.ping.style.height = '60px';
      ctx.dotAt = at;
    },
    frame(ctx, now) {
      const { s, x, y } = ctx.world(now.travel), p = clamp01((now.q - 0.68) / 0.32), w = mix(12, 150, 1 - (1 - p) ** 2) * s;
      ctx.dot.style.opacity = 0.9 * swell(now.q, 0, 1);
      ctx.ping.style.transform = `translate3d(${x + ctx.dotAt[0] * s - w / 2}px, ${y + ctx.dotAt[1] * s - w / 2}px, 0) scale(${w / 60})`;
      ctx.ping.style.opacity = now.dir > 0 && p > 0 ? 0.8 * (1 - p) : 0;
    },
  },

  // The rocket flies the scene in: the sky goes with the frame, its waves at the edges, and the rocket runs ahead and falls back into place.
  spacetime: {
    build(ctx) {
      const { hero, hold, link, card, next, from, to } = ctx, sky = hero.cloneNode(true), shown = (list) => [...list].find((e) => e.getClientRects().length);
      Object.assign(sky.style, { position: 'absolute', left: 0, top: 0, width: `${to.width}px`, height: `${to.height}px`, overflow: 'visible', visibility: 'visible' });
      sky.classList.add('flight__sky');
      hold.appendChild(sky);
      const rockets = [...hero.querySelectorAll('.spacetime-rocket')], i = rockets.indexOf(shown(rockets));
      const end = i >= 0 ? rockets[i].getBoundingClientRect() : null, start = link ? shown(link.querySelectorAll('.spacetime-rocket'))?.getBoundingClientRect() : null;
      const h = hero.getBoundingClientRect();
      ctx.sky = sky;
      ctx.rocket = i >= 0 ? sky.querySelectorAll('.spacetime-rocket')[i] : null;
      if (ctx.rocket && end) {
        // (Placed by its corner here, whatever places it in the page.)
        Object.assign(ctx.rocket.style, { position: 'absolute', left: 0, top: 0, animation: 'none', margin: 0, transformOrigin: '0 0' });
        ctx.rocket.style.setProperty('width', `${end.width}px`, 'important');
        ctx.rocket.style.setProperty('height', `${end.height}px`, 'important');
        ctx.rocketTo = { x: end.left - h.left, y: end.top - h.top, w: end.width };
        ctx.rocketFrom = start ? { x: start.left - from.left, y: start.top + ctx.place - from.top, w: start.width } : { ...ctx.rocketTo, x: ctx.rocketTo.x - 0.5 * to.width };
      }
      // The card's own planets over the banner's, until they are there.
      const planets = card && shown(link.querySelectorAll('.spacetime-planets'));
      if (planets) {
        const r = planets.getBoundingClientRect();
        ctx.planets = planets.cloneNode(true);
        ctx.planets.className = 'flight__planets';
        Object.assign(ctx.planets.style, { width: `${r.width}px`, height: `${r.height}px`, objectFit: getComputedStyle(planets).objectFit });
        hold.insertBefore(ctx.planets, null);
        ctx.planetsAt = { x: r.left, y: r.top + ctx.place - from.top };
        if (ctx.rocket) { ctx.over = element('flight__over', hold); ctx.over.appendChild(ctx.rocket); }
      }
      ctx.low = [...sky.querySelectorAll('.spacetime-wave-layer--bottom, .spacetime-planets')];
      ctx.high = [...sky.querySelectorAll('.spacetime-stars-container, .spacetime-wave-svgs')];
      ctx.high.forEach((e) => { e.style.height = `${Math.max(from.height, to.height) + 2}px`; e.style.bottom = 'auto'; });
      ctx.tall = Math.max(from.height, to.height) + 2;
      ctx.next = next;
    },
    frame(ctx, now) {
      const { from, to } = ctx, top = mix(from.top, to.top, now.open), h = mix(from.height, to.height, now.open);
      ctx.sky.style.transform = `translate3d(${to.left}px, ${top}px, 0)`;
      for (const e of ctx.low) {
        const wave = e.classList.contains('spacetime-wave-layer');
        e.style.transform = `translate3d(0, ${wave ? h - ctx.tall : h - to.height}px, 0)`;
        if (!wave && ctx.planets) e.style.opacity = now.dir > 0 ? now.at(0, 0.24, linear) : now.at(0.7, 0.95, linear);
      }
      if (ctx.planets) { ctx.planets.style.transform = `translate3d(${ctx.planetsAt.x}px, ${top + ctx.planetsAt.y + (h - from.height)}px, 0)`; ctx.planets.style.opacity = 1 - (now.dir > 0 ? now.at(0, 0.24, linear) : now.at(0.7, 0.95, linear)); }
      if (ctx.rocket) {
        const a = ctx.rocketFrom, b = ctx.rocketTo, v = now.travel, w = mix(a.w, b.w, v), ahead = (ctx.next ? 0.16 : 0.1) * to.width * swell(now.q, 0, 1) * (now.dir > 0 ? 1 : -0.6);
        const at = ctx.over ? top : 0;
        ctx.rocket.style.setProperty('transform', `translate3d(${mix(a.x, b.x, v) + ahead}px, ${at + mix(a.y, b.y, v)}px, 0) scale(${w / b.w})`, 'important');
      }
    },
  },

  // The card's red floods the screen, and its screenshot goes to where the working demo stands in the article.
  nexus: {
    build(ctx) {
      const { hold, link, card, from, to } = ctx;
      hold.style.background = '#D8132A';
      const pictures = link ? [...link.querySelectorAll('.work-card-nexus-demo, .work-card-nexus-mobile-demo')] : [], shot = pictures.find((e) => e.getClientRects().length);
      if (!shot || !card) return;
      const r = shot.getBoundingClientRect();
      ctx.shot = new Image();
      ctx.shot.alt = '';
      ctx.shot.src = shot.currentSrc || shot.src;
      ctx.shot.className = 'flight__layer flight__shot';
      // Until the article has said where its demo is, about there.
      const wide = to.width > 600, vh = to.height / 100, title = wide ? Math.min(150, Math.max(48, Math.min(0.084 * to.width, 14 * vh))) : Math.min(48, (to.width - 48) / 8.4);
      const frame = Math.min(1120, to.width * (wide ? 0.84 : 0.888)), guess = frame * (frame > 1000 ? 0.942 : 0.98);
      ctx.demo = ctx.demo || (() => null);
      ctx.guess = { x: (to.width - guess) / 2, y: Math.min(88, Math.max(40, 7 * vh)) + 143 + 4 * title + Math.min(60, Math.max(32, 5 * vh)) + (frame > 1000 ? 34 : 6), w: guess };
      ctx.shotFrom = { x: r.left, y: r.top + ctx.place, w: r.width };
      ctx.shotSize = Math.max(r.width, guess);
      ctx.shot.style.width = `${ctx.shotSize}px`;
      ctx.shot.style.height = `${ctx.shotSize * r.height / r.width}px`;
      hold.appendChild(ctx.shot);
      ctx.goal = null;
    },
    // The article has said where its demo is only now: the last of the way.
    async settle(ctx, gsap) {
      const there = ctx.shot && ctx.demo();
      if (!there || !ctx.goal || Math.abs(there.x - ctx.goal.x) + Math.abs(there.y - ctx.goal.y) + Math.abs(there.w - ctx.goal.w) < 1.5) return;
      const p = { ...ctx.goal };
      await gsap.to(p, { ...there, duration: 0.35, ease: 'power2.inOut', onUpdate: () => { ctx.shot.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) scale(${p.w / ctx.shotSize})`; } });
    },
    frame(ctx, now) {
      if (!ctx.shot) return;
      const there = ctx.demo() || ctx.guess;
      // (If the article says it on the way, it is steered there, not thrown.)
      ctx.goal = !ctx.goal || now.q < 0.05 ? { ...there } : { x: mix(ctx.goal.x, there.x, 0.2), y: mix(ctx.goal.y, there.y, 0.2), w: mix(ctx.goal.w, there.w, 0.2) };
      if (now.q > 0.97) ctx.goal = { ...there };
      const goal = ctx.goal, v = now.travel, a = ctx.shotFrom, w = mix(a.w, goal.w, v);
      ctx.shot.style.transform = `translate3d(${mix(a.x, goal.x, v)}px, ${mix(a.y, goal.y, v)}px, 0) scale(${w / ctx.shotSize})`;
    },
  },
};
