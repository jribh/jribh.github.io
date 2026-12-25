// The dark behind the Work section: a band that covers the screen between a top edge (--t) and a bottom edge (--b), in % of the
// screen height, graded over a long eased ramp to solid black. The scene racks out of focus behind it by itself (sceneCalm.js).
// (Two full-screen backdrop blurs lay along its edges as well. Over a scene out of focus they could hardly be seen, and they were
// drawn afresh at every frame of the way in and out.)
//
// Entering the Work section the top edge rises from the bottom of the screen to above the top; leaving it,
// the bottom edge rises the same way, so the scene comes back from below as the section scrolls away.

const T_CLEAR = 108;   // --t at which nothing is covered
const T_FULL = -80;    // --t at which the top of the screen is solid black
const B_FULL = 180;    // --b at which the bottom of the screen is solid black
const B_CLEAR = -8;    // --b at which nothing is covered
const TALL = 340;      // the band's height, in % of the screen's (.veil__dark in styles.css)

let veil = null;
let lastKey = '';
// The band's edges as last set, for the colours at the screen's edges (screenEdges.js). onVeilUpdate's callbacks run on
// every update (the scroll), after the scrim (#dark-overlay) is set for it too.
const edges = { t: T_CLEAR, b: B_FULL, visible: false };
const listeners = [];
// How dark the band is at p% of the screen height: .veil__dark's gradient in styles.css (keep the two the same).
const RAMP = [0, 0.08, 0.24, 0.55, 1]; // every 20% in from an edge
export function veilDarkAt(p) {
  if (!edges.visible) return 0;
  const x = Math.max(0, Math.min(p - edges.t, edges.b - p)) / 20;
  const i = Math.min(Math.floor(x), RAMP.length - 2);
  return lerp(RAMP[i], RAMP[i + 1], Math.min(x - i, 1));
}
export function onVeilUpdate(fn) { listeners.push(fn); }
/** The band's edges, for the phones' scene, which draws it itself (phone/scene.js; there #blinds-overlay is taken out). */
export const veilEdges = () => edges;

function build(root) {
  const el = document.createElement('div');
  el.className = 'veil';
  const dark = document.createElement('div');
  dark.className = 'veil__dark';
  el.appendChild(dark);
  root.appendChild(el);
  return { root, el, dark };
}

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * enter: 0 → 1 as the Work section arrives; exit: 0 → 1 as it leaves.
 * Marks #blinds-overlay[data-blinds-covered] when the screen is solid black, so the scene can stop rendering.
 */
export function updateVeil(enter, exit) {
  const t = lerp(T_CLEAR, T_FULL, enter);
  const b = lerp(B_FULL, B_CLEAR, exit);
  const clear = enter <= 0 || exit >= 1;
  const covered = enter >= 1 && exit <= 0;
  edges.t = t; edges.b = b; edges.visible = !clear;
  for (const fn of listeners) fn(edges);
  const root = document.getElementById('blinds-overlay');
  if (!root) return;
  if (!veil) veil = build(root);
  const key = `${t.toFixed(2)}|${b.toFixed(2)}`;
  if (key === lastKey) return;
  lastKey = key;

  // One band, taller than the screen by far (TALL): it hangs from its top edge on the way in and stands on its bottom edge on the way
  // out. In between, the screen is solid either way.
  veil.dark.style.transform = `translate3d(0, ${((exit > 0 ? b - TALL : t) / TALL * 100).toFixed(3)}%, 0)`;
  veil.el.style.visibility = clear ? 'hidden' : 'visible';
  root.dataset.blindsCovered = covered ? '1' : '0';
}
