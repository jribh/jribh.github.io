// iPhones, held upright: Safari (from iOS 26 on) shows the page itself behind its status bar and its floating toolbar, softly blurred, unless
// something pinned to the screen touches that edge. `position: fixed` is cut off at both bars; a box of the page's own isn't. So what
// fills the screen over the home page (a project's page, the stage a card opens on: flight.js) is such a box, laid where the page is
// held still (html.under-bars in styles.css; index.htm finds these phones and sets --up and --screen).
//   --up      how far such a box begins above the page's area: more than the tallest status bar
//   --screen  its height, down past the screen's end
//   --at      where the page is held
//   --below   how much of it lies under the page's area, where Safari's toolbar is
const root = document.documentElement, upright = matchMedia('(orientation: portrait)');
const px = (name) => parseFloat(root.style.getPropertyValue(name)) || 0;
const FOUND = root.classList.contains('under-bars'), UP = px('--up'), SCREEN = px('--screen');

export const underBars = () => FOUND && upright.matches;
/** What fills the screen, from the page's area (px): the area itself where nothing shows behind the bars. */
export const screenBox = () => (underBars() ? { top: -UP, height: SCREEN } : { top: 0, height: window.innerHeight });
/** How much of that lies above and below the page's area. */
export const edges = () => (underBars() ? { top: UP, bottom: Math.max(0, SCREEN - UP - window.innerHeight) } : { top: 0, bottom: 0 });

/** The page is held here from now on. */
export function holdAt(y = window.scrollY) {
  if (!FOUND) return;
  root.style.setProperty('--at', `${y}px`);
  root.style.setProperty('--below', `${edges().bottom}px`);
}
if (FOUND) window.addEventListener('resize', () => { if (root.classList.contains('home-locked')) holdAt(); }, { passive: true });
window.__screenEdges = edges; // (the case study's frame asks: case-studies/nexus/index.html)
