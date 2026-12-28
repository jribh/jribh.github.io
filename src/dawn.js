// The light that comes up with LET'S TALK: as Contact's heading enters at the bottom of the screen, the page's other
// mode (light over dark, dark over light) rises from below like a sunrise, and covers the screen by the time the
// heading is about half way up it. The scroll drives it: it goes as fast as the page does, stops with it, and sinks
// again on the way back up. It keeps just ahead of the copy, so the copy is always set on the light that has come.
//
// Its edge is a low, soft dome (the same curve as the iridescent light's, iridescence.js), and between dark and light
// it passes through ember and peach. Every part of the scene works it out for each pixel (dawnAt, in
// IRID_COVER_GLSL): the room, the head, the eyes. What belongs to the whole picture (the grade, the grain, the glass's
// shading) follows its share of the screen, and the page's own pieces turn as it passes them (sceneTheme.js).
//
// Heights are in screens from the bottom edge.
export const DAWN = {
  soft: 0.32,   // half the depth of its edge
  at: 0.22,     // where the edge's middle is as the heading enters: the heading comes into light
  speed: 2.3,   // its climb, in screens for each screen scrolled
  low: -0.45,   // below this nothing of it shows ...
  high: 1.5,    // ... and above this the screen is all its own (its dome, its softness and the head's lag included)
  warm: 4.6,    // how far ahead (in its own climb) the light head is asked for, if it isn't there by then: two screens before it shows
};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** How much of it there is at height h, its edge at `front`. (The middle of the screen: its sides lag a little.) */
export function dawnCover(front, h) {
  const t = clamp01(0.5 - 0.5 * (h - front) / DAWN.soft);
  return t * t * (3 - 2 * t);
}

/** Where the scroll has its edge. y: the scroll, talk: the heading's top on the page, vh: the screen's height (px). */
export function dawnFront(y, talk, vh) {
  return Number.isFinite(talk) && talk > 0 ? DAWN.at + DAWN.speed * (y - (talk - vh)) / vh : -10;
}
