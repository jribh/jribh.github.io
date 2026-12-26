// The end of a project's page: the next project's own banner, cut off below, under its name. Clicked, it goes up to the top and the page
// opens around it (flight.js), as a card on the home page does.
const LEFT = new Set(['tata-neu', 'song-lyrics', 'remote-touch', 'axis']); // (where the words stand clear of the picture)
const TWO_LINES = new Set(['spacetime', 'song-lyrics']); // (as on their cards)

/** doc: the next project's page; project: the one of projects.js; href: its address. Returns the link, to go below the page's text. */
export function nextBanner(doc, project, href) {
  const hero = doc.querySelector('.project-details-hero');
  if (!hero || !project) return null;
  const make = (tag, className, ...children) => { const e = document.createElement(tag); e.className = className; e.append(...children); return e; };
  const art = document.importNode(hero, true), [light, name] = project.title;
  art.classList.add('pj-next__art');
  art.querySelectorAll('img').forEach((i) => { i.alt = ''; i.removeAttribute('fetchpriority'); });
  const arrow = make('span', 'pj-next__arrow', '→');
  arrow.setAttribute('aria-hidden', 'true');
  const title = make('div', 'pj-next__title', ...(light ? [make('span', 'wc-title__lead', light), ' '] : []), name);
  const a = make('a', `pj-next pj-next--${project.key} pj-next--${LEFT.has(project.key) ? 'left' : 'right'}${TWO_LINES.has(project.key) ? ' pj-next--two' : ''}`, art,
    make('div', 'pj-next__copy', make('div', 'pj-next__kicker', 'Next Up ', arrow), title));
  a.href = href;
  return a;
}
