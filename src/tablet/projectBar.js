// Tablets: the colour of Safari's bar (barColour.js) while a project lies over the home page. It goes along with the project's banner
// (statusColour.js), and in Nexus with the article's red and paper, which the article tells itself (case-studies/nexus, portfolio.ts). The home
// page's scene has it otherwise (phone/scene.js, tints).
import { alongBanner, bannerRead, DARK, css } from '../statusColour.js';

const RED = [216, 19, 42]; // Nexus's opening
let page = null, along = null, shown = '';

function set(c) {
  const colour = css(c);
  if (colour === shown) return;
  shown = colour;
  document.body.style.setProperty('--bar', colour); // (tablet.css)
}
const follow = () => { if (page && along) set(along(page.scrollTop)); };
async function measure() {
  const at = page, hero = page?.querySelector(':scope > .project-details-hero:not(.is-behind)');
  if (hero) await bannerRead(hero);
  if (at !== page || (hero && !hero.isConnected)) return; // (another page by now)
  along = hero ? alongBanner(hero) : page?.querySelector('iframe') ? null : () => DARK;
  if (along) follow();
}
window.addEventListener('portfolio:project-overlay', (e) => {
  document.body.classList.add('bar-turns'); // (from the one page's colour to the other's: a fade, not a step)
  setTimeout(() => document.body.classList.remove('bar-turns'), 420);
  if (!e.detail?.open) { page = along = null; shown = ''; return; }
  page = document.getElementById('project-overlay');
  shown = '';
  if (page?.querySelector('iframe') || page?.dataset.href?.includes('/nexus')) set(RED);
  measure();
});
document.addEventListener('scroll', (e) => { if (e.target === page) follow(); }, { capture: true, passive: true });
// (Its pictures can come later than the page.)
document.addEventListener('load', (e) => { if (page && e.target.matches?.('.project-details-hero img') && page.contains(e.target)) measure(); }, true);
window.addEventListener('resize', () => setTimeout(measure, 300), { passive: true });
/** From Nexus's frame: what is at the top of the article ([r, g, b]). */
window.__barColour = (c) => { if (page) set(c); };
