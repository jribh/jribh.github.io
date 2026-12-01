// A project page opened directly (not over the home page): side strips that follow the window scroll.
// Opened from the home page, the router gives the overlay the same strips instead.
import { setRailContext, projectItems, windowContext } from './sideRail.js';
import { projectFor } from './projects.js';
import './backButtonScroll.js';

function init() {
  const main = document.querySelector('.project-details-content');
  if (!main) return;
  const project = projectFor(window.location.href);
  const label = project ? `${project.name} · ${project.kind}` : 'Project';
  setRailContext(windowContext(label, projectItems(main)), { delay: 300 });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
