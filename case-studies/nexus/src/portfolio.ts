// What the article shares with the portfolio around it: the cursor, the wheel, and when it is shown. (Its links back to the home page,
// and telling it that the first screen is ready, can't wait for the scripts: index.html.)
import "../../../src/cursor.js";
import { smoothWheel } from "../../../src/scrollFeel.js";

declare global {
  interface Window { __refreshCursorTargets?: (root?: ParentNode) => void }
}

const framed = window.parent !== window;

/** Resolves when the page behind the blinds shows (at once when the article is opened directly): what isn't on the first screen waits
 *  for it, as building it would hold the blinds up. */
export const shown = new Promise<void>((done) => {
  if (!framed) return done();
  window.addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "portfolio:shown") done(); });
  setTimeout(done, 4000);
});

export function startPortfolioShell() {
  if (matchMedia("(pointer: fine)").matches) document.documentElement.classList.add("has-custom-cursor");
  // The same wheel glide as the rest of the portfolio. The article's effects read scrollY every frame,
  // so they follow it as they follow native scrolling.
  smoothWheel(window);

  // The demos mount and change after load, so wire new elements as they appear.
  const app = document.getElementById("app")!;
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; window.__refreshCursorTargets?.(app); });
  }).observe(app, { childList: true, subtree: true });

  // Phones: the blur band behind "All projects" (article.css) shows only once the page has scrolled.
  const back = document.querySelector<HTMLElement>("[data-back]");
  if (back) {
    const sync = () => back.classList.toggle("is-scrolled", window.scrollY > 8);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
  }
}
