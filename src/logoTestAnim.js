// The loading screen's logo. It is in the page and draws itself in CSS (index.htm, styles.css), from the first paint on, whatever
// the scripts are doing; this only says how far it has got, and when it is done.
import { FILMED } from './layout.js';

const HOLD_MS = 400; // it rests this long, drawn, before the scene may open

// (The last of its strokes to finish, 2.2 s after the first began.)
const stroke = document.querySelector('.loading-logo__h');
const drawing = stroke && stroke.getAnimations ? stroke.getAnimations()[0] : null;
const lasts = drawing ? drawing.effect.getComputedTiming().endTime : 0;
let began = 0; // (once it is drawn, its own clock stands still)

/** How far the logo has got, its rest included, 0..1 (the loading bar keeps behind it: loadProgress.js). */
export function logoProgress() {
  if (!(lasts > 0)) return 1;
  const run = drawing.playState === 'finished' ? performance.now() - began : drawing.currentTime || 0;
  return Math.min(1, run / (lasts + HOLD_MS));
}

/** Whether it is drawn. */
export const logoIsDrawn = () => !(lasts > 0) || drawing.playState === 'finished';

/** Resolves once the logo is drawn. */
export const logoDrawn = drawing ? drawing.finished.catch(() => {}).then(() => { began = performance.now() - lasts; }) : Promise.resolve();

/** Resolves once it is drawn and has rested a moment. */
export const logoAnimationComplete = logoDrawn.then(() => new Promise((done) => setTimeout(done, HOLD_MS)));

/** Runs what only the page below needs (its reveals, its triggers) after so many ms; on phones and tablets not before the logo is
 *  drawn: Safari draws it on the thread the scripts run on, and each of these cost it two or three frames. */
export const afterLogo = (fn, ms) => { setTimeout(() => { if (FILMED) logoDrawn.then(fn); else fn(); }, ms); };
