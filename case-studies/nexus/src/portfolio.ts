// What the article shares with the portfolio around it: the same cursor, and the way back.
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

/** Tells the home page that the first screen is ready: built, and in its own type. */
function sayReady() {
  const type = Promise.all(['400 40px "Anton"', '400 16px "Archivo Variable"'].map((f) => document.fonts.load(f))).catch(() => {});
  Promise.race([type, new Promise((r) => setTimeout(r, 2500))]).then(() => window.parent.postMessage({ type: "portfolio:ready" }, location.origin));
}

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

  // Opened from the home page, the article is in a frame over it: the home page closes it, or opens the
  // next project in its place.
  if (framed) {
    sayReady();
    document.querySelector("[data-back]")?.addEventListener("click", (e) => {
      e.preventDefault();
      window.parent.postMessage({ type: "portfolio:close" }, location.origin);
    });
    document.querySelectorAll<HTMLAnchorElement>("[data-next]").forEach((a) =>
      a.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        window.parent.postMessage({ type: "portfolio:open", key: a.dataset.next, href: a.href }, location.origin);
      }),
    );
  }
}
