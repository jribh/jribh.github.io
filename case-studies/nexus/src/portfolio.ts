// What the article shares with the portfolio around it: the same cursor, and the way back.
import "../../../src/cursor.js";
import { smoothWheel } from "../../../src/scrollFeel.js";

declare global {
  interface Window { __refreshCursorTargets?: (root?: ParentNode) => void }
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
  if (window.parent !== window) {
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
