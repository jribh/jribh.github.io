// The projects, in the order of the home page (and of the Previous / Next links on project pages).
// hrefs are the built page names: Parcel writes project-details-*.htm out as .html.
// color: the page-transition blinds, from the dominant colour of the project's card on the home page
// (measured from the rendered card), kept mid-deep so it reads as the project's colour without glaring.
export const PROJECTS = [
  { key: 'nexus', href: 'nexus/', name: 'Nexus', kind: 'Case study', color: 'hsl(353 66% 38%)' },             // card red #D8182E
  { key: 'axis', href: 'project-details-axis.html', name: 'AXIS', kind: 'Case study', color: 'hsl(33 72% 35%)' }, // amber
  { key: 'enterprise', href: 'project-details-enterprise.html', name: 'Enterprise patterns', kind: 'Case study', color: 'hsl(84 40% 26%)' }, // chart green
  { key: 'spacetime', href: 'project-details-spacetime.html', name: 'Space and Time', kind: 'Exploratory', color: 'hsl(231 58% 37%)' }, // deep blue
  { key: 'tata-neu', href: 'project-details-tata-neu.html', name: 'TATA Neu', kind: 'Exploratory', color: 'hsl(248 44% 42%)' },   // lavender-indigo
  { key: 'song-lyrics', href: 'project-details-song-lyrics.html', name: 'Song Lyrics', kind: 'Exploratory', color: 'hsl(279 42% 33%)' }, // violet
  { key: 'remote-touch', href: 'project-details-remote-touch.html', name: 'Remote Touch', kind: 'Exploratory', color: 'hsl(235 44% 33%)' }, // navy
  { key: 'guardian', href: 'project-details-guardian.html', name: 'Guardian', kind: 'Exploratory', color: 'hsl(212 26% 32%)' },  // steel slate
];

/**
 * The file the Nexus frame loads. Named in full rather than as the folder "nexus/": a Parcel dev server
 * answers folder URLs it has no route for with the home page, but it (and GitHub Pages) serves this file.
 */
export const NEXUS_ENTRY = 'nexus/index.html';

/** The project a URL or path points at, or null. */
export function projectFor(url) {
  let path;
  try { path = new URL(url, window.location.href).pathname; } catch { return null; }
  if (/\/nexus(\/(index\.html)?)?$/.test(path)) return PROJECTS[0];
  const m = path.match(/\/(project-details-[a-z-]+\.html?)$/);
  if (!m) return null;
  const file = m[1].replace(/\.htm$/, '.html');
  return PROJECTS.find((p) => p.href === file) || null;
}
