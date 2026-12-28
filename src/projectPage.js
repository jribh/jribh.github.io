// A project page opened directly (not over the home page): side strips that follow the window scroll.
// Opened from the home page, the router gives the overlay the same strips instead.
import { setRailContext, projectItems, windowContext } from './sideRail.js';
import { projectFor } from './projects.js';
import './backButtonScroll.js';
import { smoothWheel } from './scrollFeel.js';
import { bannerIn, fadeAsTheyCome, loadInOrder } from './projectMedia.js';
import { nextBanner } from './projectNext.js';
import { projectMotion } from './projectMotion.js';
import { statusColour } from './statusColour.js';

function init() {
  const main = document.querySelector('.project-details-content');
  if (!main) return;
  const project = projectFor(window.location.href);
  const label = project ? `${project.name} · ${project.kind}` : 'Project';
  setRailContext(windowContext(label, projectItems(main)));
  const hero = document.querySelector('.project-details-hero');
  fadeAsTheyCome(document);
  const watch = projectMotion();
  watch(main);
  const nav = main.querySelector('.pj-nav');
  (hero ? bannerIn(hero) : Promise.resolve()).then(() => { statusColour(hero); return loadInOrder(document); }).then(async () => {
    // The next project's banner at the end, as over the home page (projectRouter.js). Without it, its plain link stays.
    if (!nav || navigator.connection?.saveData) return;
    const href = nav.querySelector('a').getAttribute('href'), page = await fetch(href).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))));
    const banner = nextBanner(new DOMParser().parseFromString(page, 'text/html'), projectFor(href), href);
    if (!banner) return;
    nav.remove();
    main.after(banner);
    watch(banner);
    document.body.classList.add('has-next');
    window.__refreshCursorTargets?.(banner);
  }).catch(() => {});
  // The same wheel glide as the home page and the project overlay.
  smoothWheel(window);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
