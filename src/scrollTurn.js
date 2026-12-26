// Whether a page is on its way down, for what steps aside meanwhile and comes back on the way up: the phones' navigation (phone/navSize.js), "All
// projects" (backButtonScroll.js, and Nexus's own: case-studies/nexus, portfolio.ts).
const TURN = 28; // px it has to go one way before that counts: a finger's rest wavers by a few

/** Returns step(y, most): y the scroll, most the furthest it goes. True on the way down. */
export function scrollTurn(from = 0) {
  let down = false, last = from;
  return (at, most = Infinity) => {
    const y = Math.max(0, Math.min(most, at)); // (pulled past its ends, a page springs back: that isn't a turn)
    if (y > last !== last > from && y !== last) from = last; // turned round
    last = y;
    if (y - from > TURN) down = true; else if (from - y > TURN) down = false;
    return down;
  };
}
/** How far a page goes, asked seldom: it makes the browser lay the page out. */
export function furthest(measure) {
  let most = Infinity, at = -1e9;
  return () => { const now = performance.now(); if (now - at > 1000) { at = now; most = measure(); } return most; };
}
