// Tablets: Safari's bar lies along the top of the page there, with the clock in it, and is filled with the page's background colour (the body's), nearly
// opaque; the page can't show through it as on an iPhone (underBars.js). It takes a new colour at every frame, at no cost. So the scene, a
// project's banner and Nexus tell it the colour of what touches it, and run into it without a seam.
//
// In Dark Mode it takes no colour lighter than about the middle: Safari shows its own black bar then, whatever the page's colour scheme or
// theme colour (seen on an iPad Pro, Safari 26.5, 2026-12-26, its screen recorded). At the bottom of the screen Safari has nothing.
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const LIGHTEST = 0.2;                  // (luminance: 128 of 255 is 0.216, where it had gone)
export const SAFARIS_OWN = [12, 12, 13]; // its own bar in Dark Mode

const linear = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4;
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Whether the bar takes this colour ([r, g, b], 0..255). */
export const barTakes = (c) => !darkMode.matches || luminance(c) < LIGHTEST;
/** What it then shows. */
export const barShows = (c) => (barTakes(c) ? c : SAFARIS_OWN);
