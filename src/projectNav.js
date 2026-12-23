// Phones: the foot of a project page is where people decide whether to see another, so there the next project is named, large,
// in its own colour (styles.css, .pj-nav--named). Wider screens keep the two quiet buttons.
import { projectFor } from './projects.js';

const LEAD = { nexus: 'Redefining', axis: 'Designing', enterprise: 'Data-dense', spacetime: 'Visualising', 'song-lyrics': 'Visualising' };
const NAME = { enterprise: 'Enterprise' };

export function nameProjectNav(root) {
  const nav = root && root.querySelector('.pj-nav');
  if (!nav || !matchMedia('(width <= 768px)').matches) return;
  const next = nav.querySelector('.pj-nav__link--next'), project = next && projectFor(next.getAttribute('href'));
  if (!project) return;
  next.textContent = '';
  const add = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; next.append(s, ' '); };
  add('pj-nav__next', 'Next project');
  if (LEAD[project.key]) add('pj-nav__lead', LEAD[project.key]);
  add('pj-nav__subject', NAME[project.key] || project.name);
  next.style.setProperty('--next', project.color);
  nav.classList.add('pj-nav--named');
}
