// Phones: the loading screen's logo goes to its place on the page. It stays where it was drawn as the screen lifts, then moves up and shrinks to
// where the page's own stands (.home-logo) together with the head, which comes up from looking down: the same start, length and curve
// (intro.js, HEAD). There the page's own takes over. Null where the page has none (a phone on its side, tablets).
// What of each drawing is the logo: left, top, width, height, as shares of its box (index.htm, 48 x 48; logo.svg, 150 x 151).
const DRAWN = [3.18 / 48, 5.91 / 48, 41.25 / 48, 36.25 / 48], OWN = [9.82 / 150, 19.33 / 151, 129.8 / 150, 112.4 / 151];

/** tl: the opening's timeline, which the way is added to; at, takes (s), ease: the head's. */
export function logoWay(tl, { at, takes, ease }) {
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
  tl.to(e, { x, y, scale: s, duration: takes, ease, force3D: true, onUpdate() { svg.style.opacity = place.style.opacity; } }, at); // (scrolled meanwhile, it goes as the page's own does: begin.js)
  tl.set(own, { opacity: 1 }, at + takes);
  tl.to(e, { opacity: 0, duration: 0.16, ease: 'none' }, at + takes);
  tl.call(() => e.remove(), null, at + takes + 0.2);
  return e;
}
