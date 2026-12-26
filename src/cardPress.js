// A card under a finger or a pressed mouse button darkens a little, and lights up again as it opens (flight.js takes the dark over as
// it is). A finger that sets off to scroll across the cards leaves them as they are.
const LINKS = '.work-card-link, .pj-next';
const HOLD = 60; // ms a finger rests on a card before it counts

let on = null, timer = 0;
const letGo = () => { clearTimeout(timer); on?.classList.remove('is-pressed'); on = null; };

export function watchPresses() {
  const press = (link) => { letGo(); on = link; link.classList.add('is-pressed'); };
  document.addEventListener('pointerdown', (e) => {
    const link = e.button === 0 && e.target.closest?.(LINKS);
    letGo();
    if (!link) return;
    if (e.pointerType === 'mouse') press(link); else timer = setTimeout(press, HOLD, link);
  }, { passive: true });
  // (The click comes just after the finger has gone: until then it stays, and if that opens the card, until it is on its way.)
  document.addEventListener('pointerup', () => { clearTimeout(timer); timer = setTimeout(letGo, 260); }, { passive: true });
  document.addEventListener('pointercancel', letGo, { passive: true });
  // A quick tap, over before it counted.
  document.addEventListener('click', (e) => { const link = e.detail > 0 && !window.__navLock && e.target.closest?.(LINKS); if (link && on !== link) { press(link); timer = setTimeout(letGo, 260); } }, true);
}

/** How dark a card is at this moment, 0 to 1. */
export const pressOf = (link) => +getComputedStyle(link, '::before').opacity || 0;
