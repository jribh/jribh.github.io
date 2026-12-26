// The navigation on phones: always there, a little smaller while the page is read downwards, back to its full size on the way up,
// at the top and at the end, as Safari's own toolbar does. Only a scale, which the browser eases by itself (phone.css).
const TURN = 28;   // px the page has to go one way before the size changes: a finger's rest wavers by a few
const TOP = 0.35;  // of a screen from the top: full size

export function navSize(bar) {
  if (!bar) return;
  let small = false, from = Math.max(0, window.scrollY), last = from, most = 0, measuredAt = -1e9;
  const set = (v) => { if (v !== small) { small = v; bar.classList.toggle('bottom-bar--small', v); } };
  window.addEventListener('scroll', () => {
    if (window.__projectOverlayOpen) return;
    const now = performance.now();
    if (now - measuredAt > 1000) { measuredAt = now; most = document.documentElement.scrollHeight - window.innerHeight; } // (it makes the browser lay the page out: seldom)
    const y = Math.max(0, Math.min(most, window.scrollY)); // (pulled past its ends, the page springs back: that isn't a turn)
    if (y > last !== last > from && y !== last) from = last; // turned round
    last = y;
    if (y < TOP * window.innerHeight || y > most - 40) set(false);
    else if (y - from > TURN) set(true);
    else if (from - y > TURN) set(false);
  }, { passive: true });
  bar.addEventListener('focusin', () => set(false));
}
