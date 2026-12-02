// How far the 3D scene steps back behind the copy over it: 0 none, 1 full (see CALM in effects/OverlayEffects.js).
// index.js sets the target from the section on screen; main.js eases toward it each frame and hands it to the
// scene's bottom blur pass, which racks the picture out of focus and settles its tones.
const TAU = 0.4; // s: settles in ≈1.2s, like the scrim's CSS fade

let target = 0;
let value = 0;

export function setSceneCalmTarget(v) {
  target = v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Advances by dt seconds and returns the current amount. */
export function stepSceneCalm(dt) {
  const d = target - value;
  value = Math.abs(d) < 1e-4 ? target : value + d * (1 - Math.exp(-Math.min(dt, 0.1) / TAU));
  return value;
}
