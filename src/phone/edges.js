// Safari on iPhones since iOS 26 shows the page itself behind its status bar and its floating toolbar, softly blurred, unless
// something pinned to the screen touches that edge: then it fills the bar with one flat colour (WebKit, LocalFrameView
// fixedContainerEdges). So on phones nothing pinned lies along the top or the bottom edge, and the scene runs on under both.
//
// Seen on an iPhone 15 Pro (Safari 27.2, 2026-12-26, its screen recorded): `position: fixed` is cut off at both bars; `sticky` is not, as long
// as it is a good deal taller than the page's area (from 1.05 times it, WebKit no longer takes it for a pinned bar). Nor is a box of the page's
// own with its own scroll, over a page held still. At the very top of the page the status bar shows the body's background, flat, whatever
// lies above the page's start. The navigation, 6 px clear of the edge, leaves the toolbar see-through.

import { screenBox } from '../underBars.js';

/** Whether the browser shows the page behind its bars (index.htm). */
export const UNDER_BARS = document.documentElement.classList.contains('under-bars');

/** How far the scene runs on above and below the page's own area, where it is h px tall there. (On its side: not at all.) */
export function overhang(upright, h) {
  if (!UNDER_BARS || !upright) return { up: 0, down: 0 };
  const box = screenBox();
  return { up: -box.top, down: Math.max(0, box.height + box.top - h) };
}
