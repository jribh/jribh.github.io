// The loading screen's logo. It is in the page and draws itself in CSS (index.htm, styles.css), from the first paint on, whatever
// the scripts are doing; this only says how far it has got, and when it is done.

const HOLD_MS = 400; // it rests this long, drawn, before the scene may open

// (The last of its strokes to finish, 2.2 s after the first began.)
const stroke = document.querySelector('.loading-logo__h');
const drawing = stroke && stroke.getAnimations ? stroke.getAnimations()[0] : null;
const lasts = drawing ? drawing.effect.getComputedTiming().endTime : 0;

/** How far the logo's drawing has got, 0..1 (the loading bar keeps behind it: loadProgress.js). */
export function logoProgress() {
  return lasts > 0 ? Math.min(1, (drawing.currentTime || 0) / lasts) : 1;
}

/** Resolves once the logo is drawn. */
export const logoDrawn = drawing ? drawing.finished.catch(() => {}) : Promise.resolve();

/** Resolves once it is drawn and has rested a moment. */
export const logoAnimationComplete = logoDrawn.then(() => new Promise((done) => setTimeout(done, HOLD_MS)));
