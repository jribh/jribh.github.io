// Tablets: Safari's bar lies along the top of the page there, with the clock in it, and is filled with the page's background colour (the body's), nearly
// opaque; the page can't show through it as on an iPhone (underBars.js). It takes a new colour at every frame, at no cost. So the scene, a
// project's banner and Nexus tell it the colour of what touches it, and run into it without a seam.
//
// Nothing pinned (`fixed`, or `sticky` in the page's own scroll) may touch the top edge, not for a moment: from then on Safari takes the first
// colour that had, or the page had, and keeps it, also once the thing is gone. That goes for the loading screen, for a box taller than the screen
// with the edge in it, and for a soft edge added late (all tried on the iPad, each on a fresh page). Free to stay: the scene's canvas (sticky,
// taller than the screen, with nothing over it), what is pinned within a project's overlay or in Nexus's frame.
//
// In Dark Mode it takes no colour lighter than about the middle: Safari shows its own black bar then, whatever the page's colour scheme or
// theme colour; in Light Mode it takes all (seen on an iPad Pro, Safari 26.5, 2026-12-27, its screen recorded). At the bottom of the screen Safari has nothing.
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const LIGHTEST = 0.2;                  // (luminance: 128 of 255 is 0.216, where it had gone)

const linear = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4;
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Whether the bar takes this colour ([r, g, b], 0..255). */
export const barTakes = (c) => !darkMode.matches || luminance(c) < LIGHTEST;
