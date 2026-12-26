// Safari on iPhones since iOS 26 shows the page itself behind its status bar and its floating toolbar, softly blurred, unless
// something pinned to the screen touches that edge: then it fills the bar with one flat colour (WebKit, LocalFrameView
// fixedContainerEdges). So on phones nothing pinned lies along the top or the bottom edge, and the scene runs on under both.

/** Whether the browser shows the page behind its bars: Safari's version isn't in its name, so by what came with it. */
export const UNDER_BARS = CSS.supports('-webkit-touch-callout', 'none') && CSS.supports('animation-timeline', 'scroll()');

const TOP = 72;        // px: the tallest status bar (iPhone Air: 68) and a little
const LEAST_TOP = 20;  // px: the lowest
/** How far the scene runs on above and below the page's own area, where it is h px tall there. (On its side: not at all.) */
export function overhang(upright, h) {
  if (!UNDER_BARS || !upright) return { up: 0, down: 0 };
  return { up: TOP, down: Math.max(0, Math.ceil(Math.max(screen.width, screen.height) - LEAST_TOP - h)) };
}
