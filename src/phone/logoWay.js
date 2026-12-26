// Phones: the loading screen's logo goes to its place on the page. As the screen lifts, the drawn logo itself moves up and shrinks to where the
// page's own stands (.home-logo), in one movement, and that one takes over there. Null where the page has none (a phone on its side, tablets).
import { gsap } from 'gsap';

const TAKES = 0.6; // s
// (The curve a card opens on: flight.js.)
const STIFF = 7.2, WHOLE = 1 - (1 + STIFF) * Math.exp(-STIFF);
const move = (x) => (1 - (1 + STIFF * x) * Math.exp(-STIFF * x)) / WHOLE;
// What of each drawing is the logo: left, top, width, height, as shares of its box (index.htm, 48 x 48; logo.svg, 150 x 151).
const DRAWN = [3.18 / 48, 5.91 / 48, 41.25 / 48, 36.25 / 48], OWN = [9.82 / 150, 19.33 / 151, 129.8 / 150, 112.4 / 151];

/** tl: the opening's timeline; at: when the screen lifts in it (s). Adds the way to it. */
export function logoWay(tl, at) {
  const svg = document.querySelector('.loading-overlay__logo'), place = document.querySelector('.home-logo'), own = place?.querySelector('.home-logo__img:not(.home-logo__img--soft)');
  if (!svg || !own || !place.offsetWidth) return null;
  const a = svg.getBoundingClientRect(), b = own.getBoundingClientRect();
  if (!(a.width > 0 && b.width > 0) || b.bottom < 0 || b.top > window.innerHeight) return null;
  const s = (b.width * OWN[2]) / (a.width * DRAWN[2]);
  const x = b.left + b.width * OWN[0] - a.width * DRAWN[0] * s - a.left;
  const y = b.top + b.height * (OWN[1] + OWN[3] / 2) - a.height * (DRAWN[1] + DRAWN[3] / 2) * s - a.top;
  // It leaves the loading screen, which fades, for a layer of its own on the page. (Drawn: moved in the page, it would draw itself again.)
  const e = document.createElement('div');
  e.className = 'logo-way';
  e.setAttribute('aria-hidden', 'true');
  Object.assign(e.style, { left: `${a.left}px`, top: `${a.top + window.scrollY}px`, width: `${a.width}px`, height: `${a.height}px` });
  const room = document.createElement('div'); // (what is under it stays where it is)
  Object.assign(room.style, { width: `${a.width}px`, height: `${a.height}px` });
  svg.replaceWith(room);
  svg.classList.add('is-drawn');
  e.append(svg);
  document.body.append(e);
  const p = { x: 0 };
  tl.to(p, { x: 1, duration: TAKES, ease: 'none', onUpdate() { const v = move(p.x); e.style.transform = `translate3d(${x * v}px, ${y * v}px, 0) scale(${1 + (s - 1) * v})`; } }, at);
  tl.set(own, { opacity: 1 }, at + TAKES);
  tl.to(e, { opacity: 0, duration: 0.16, ease: 'none' }, at + TAKES);
  tl.call(() => e.remove(), null, at + TAKES + 0.2);
  return e;
}
