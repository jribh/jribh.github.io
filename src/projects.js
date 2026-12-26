// The projects, in the order of the home page (and of the Previous / Next links on project pages).
// hrefs are the built page names: Parcel writes project-details-*.htm out as .html.
export const PROJECTS = [
  { key: 'nexus', href: 'nexus/', name: 'Nexus', kind: 'Case study' },
  { key: 'axis', href: 'project-details-axis.html', name: 'AXIS', kind: 'Case study' },
  { key: 'enterprise', href: 'project-details-enterprise.html', name: 'Enterprise patterns', kind: 'Case study' },
  { key: 'spacetime', href: 'project-details-spacetime.html', name: 'Space and Time', kind: 'Exploratory' },
  { key: 'tata-neu', href: 'project-details-tata-neu.html', name: 'TATA Neu', kind: 'Exploratory' },
  { key: 'song-lyrics', href: 'project-details-song-lyrics.html', name: 'Song Lyrics', kind: 'Exploratory' },
  { key: 'remote-touch', href: 'project-details-remote-touch.html', name: 'Remote Touch', kind: 'Exploratory' },
  { key: 'guardian', href: 'project-details-guardian.html', name: 'Guardian', kind: 'Exploratory' },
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
