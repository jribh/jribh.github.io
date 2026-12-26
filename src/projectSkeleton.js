// A project's page before it is there: its banner and its name, which are known, and in place of the rest the shapes of what is coming.
import { artOf } from './projectArt.js';

const bar = (className) => { const e = document.createElement('div'); e.className = `sk ${className}`; return e; };

/** key: the project's; link: its card (its title is the page's heading). { hero, main } */
export function skeletonPage(key, link) {
  const art = artOf(key), hero = document.createElement('header'), main = document.createElement('main');
  hero.className = `project-details-hero ${art?.hero || ''}`;
  if (art?.until) hero.style.setProperty('--until', art.until);
  if (art?.grain) hero.style.setProperty('--grain', art.grain);
  if (art?.banner) { const i = new Image(); i.alt = ''; i.className = art.imgClass || ''; i.src = art.banner.src; hero.appendChild(i); }
  // (Space and Time's is a scene, not a picture: the card has it.)
  if (key === 'spacetime' && link) {
    const scene = [...link.querySelectorAll('.work-card-background, .work-card-mobile-banner, .pj-next__art')].find((e) => e.getClientRects().length);
    if (scene) hero.append(...[...scene.cloneNode(true).childNodes]);
  }
  main.className = 'project-details-content is-skeleton';
  main.setAttribute('aria-busy', 'true');
  const h1 = document.createElement('h1'), title = link?.querySelector('.work-card-mobile-title, .pj-next__title');
  h1.className = `pd-type-h1${art?.two ? ' pd-type-h1--two' : ''}`;
  if (title) h1.append(...[...title.cloneNode(true).childNodes]);
  const text = document.createElement('div');
  text.className = 'sk-text';
  text.append(bar('sk--h2'), bar(''), bar(''), bar(''), bar('sk--short'), bar('sk--picture'));
  main.append(h1, bar('sk--lede'), bar('sk--date'), text);
  return { hero, main };
}
