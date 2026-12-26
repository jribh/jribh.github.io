// A project's page before it is there: its banner, which is known, and in place of the rest the shapes of what is coming.
import { artOf } from './projectArt.js';

const bar = (className) => { const e = document.createElement('div'); e.className = `sk ${className}`; return e; };

/** key: the project's; link: its card. { hero, main } */
export function skeletonPage(key, link) {
  const art = artOf(key), hero = document.createElement('header'), main = document.createElement('main');
  hero.className = `project-details-hero ${art?.hero || ''}`;
  if (art?.until) hero.style.setProperty('--until', art.until);
  if (art?.wash) hero.style.setProperty('--wash', art.wash);
  if (art?.banner) { const i = new Image(); i.alt = ''; i.className = art.imgClass || ''; i.src = art.banner.src; hero.appendChild(i); }
  // (Space and Time's is a scene, not a picture: the card has it.)
  if (key === 'spacetime' && link) {
    const scene = [...link.querySelectorAll('.work-card-background, .work-card-mobile-banner, .pj-next__art')].find((e) => e.getClientRects().length);
    if (scene) hero.append(...[...scene.cloneNode(true).childNodes]);
  }
  main.className = 'project-details-content is-skeleton';
  main.setAttribute('aria-busy', 'true');
  const all = document.createElement('a');
  all.className = 'pj-btn pj-btn--back pd-back-button';
  all.href = './';
  all.dataset.allProjects = '';
  all.innerHTML = '<span class="pj-btn__arrow" aria-hidden="true">&larr;</span>All projects';
  const h1 = document.createElement('h1');
  h1.className = 'pd-type-h1';
  h1.append(bar('sk--h1'), bar('sk--h1'));
  const text = document.createElement('div');
  text.className = 'sk-text';
  text.append(bar('sk--h2'), bar(''), bar(''), bar(''), bar('sk--short'), bar('sk--picture'));
  const note = document.createElement('p');
  note.className = 'sk-note';
  note.setAttribute('role', 'status');
  note.textContent = 'Still loading. Your connection seems slow.';
  main.append(all, h1, bar('sk--date'), note, text);
  return { hero, main };
}
