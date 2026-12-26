// The navigation on phones: always there, a little smaller while the page is read downwards, back to its full size on the way up,
// at the top and at the end, as Safari's own toolbar does. Only a scale, which the browser eases by itself (phone.css).
import { scrollTurn, furthest } from '../scrollTurn.js';

const TOP = 0.35;  // of a screen from the top: full size

export function navSize(bar) {
  if (!bar) return;
  const down = scrollTurn(Math.max(0, window.scrollY)), most = furthest(() => document.documentElement.scrollHeight - window.innerHeight);
  const set = (v) => bar.classList.toggle('bottom-bar--small', v);
  window.addEventListener('scroll', () => {
    if (window.__projectOverlayOpen) return;
    const y = window.scrollY, end = most(), small = down(y, end);
    set(small && y >= TOP * window.innerHeight && y <= end - 40);
  }, { passive: true });
  bar.addEventListener('focusin', () => set(false));
}
