// What the article shares with the portfolio around it: the cursor, the wheel, and when it is shown. (Its links back to the home page,
// and telling it that the first screen is ready, can't wait for the scripts: index.html.)
import "../../../src/cursor.js";
import { smoothWheel } from "../../../src/scrollFeel.js";
import { furthest, scrollTurn } from "../../../src/scrollTurn.js";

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

  // Phones: "All projects" steps aside as the article is read downwards and comes back on the way up (article.css); at the top it is always there.
  const back = document.querySelector<HTMLElement>("[data-back]");
  if (back) {
    const down = scrollTurn(window.scrollY);
    const most = furthest(() => document.documentElement.scrollHeight - window.innerHeight);
    window.addEventListener("scroll", () => back.classList.toggle("is-away", down(window.scrollY, most()) && window.scrollY > 8), { passive: true });
    back.addEventListener("focusin", () => back.classList.remove("is-away"));
  }
}
