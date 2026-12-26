// The end of a project's page: the next project's own banner, under its name. Clicked, it goes up to the top and the page opens
// around it (flight.js), as a card on the home page does.
const LEFT = new Set(['tata-neu', 'song-lyrics', 'remote-touch', 'axis']); // (where the words stand clear of the picture)

/** doc: the next project's page; key, href: the project's. Returns the link, to go below the page's text. */
export function nextBanner(doc, key, href) {
  const hero = doc.querySelector('.project-details-hero'), title = doc.querySelector('.pd-type-h1');
  if (!hero || !title) return null;
  const a = document.createElement('a');
  a.className = `pj-next pj-next--${LEFT.has(key) ? 'left' : 'right'}${title.classList.contains('pd-type-h1--two') ? ' pj-next--two' : ''}`;
  a.href = href;
  const art = document.importNode(hero, true), copy = document.createElement('div'), kicker = document.createElement('div'), name = document.createElement('div');
  art.classList.add('pj-next__art');
  art.querySelectorAll('img').forEach((i) => { i.alt = ''; i.removeAttribute('fetchpriority'); });
  copy.className = 'pj-next__copy';
  kicker.className = 'pj-next__kicker';
  kicker.textContent = 'Next project';
  name.className = 'pj-next__title';
  name.append(...[...document.importNode(title, true).childNodes]);
  copy.append(kicker, name);
  a.append(art, copy);
  return a;
}
