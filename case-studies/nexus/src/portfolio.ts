// What the article shares with the portfolio around it: the cursor, the wheel, and when it is shown. (Its links back to the home page,
// and telling it that the first screen is ready, can't wait for the scripts: index.html.)
import "../../../src/cursor.js";
import { smoothWheel } from "../../../src/scrollFeel.js";
import { barShows } from "../../../src/barColour.js";
import { furthest, scrollTurn } from "../../../src/scrollTurn.js";

declare global {
  interface Window { __refreshCursorTargets?: (root?: ParentNode) => void; __barColour?: (c: number[]) => void }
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
    // (Over the opening's plain red it is its words alone, until the opening's own words come up behind them, in the same colour.)
    const opening = furthest(() => {
      const words = document.querySelector(".hero .kicker");
      return words ? words.getBoundingClientRect().top + window.scrollY - back.getBoundingClientRect().bottom : 0;
    });
    const sync = () => {
      const y = window.scrollY;
      back.classList.toggle("is-away", down(y, most()) && y > 8);
      back.classList.toggle("is-past", y > opening());
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    back.addEventListener("focusin", () => back.classList.remove("is-away"));
  }
  if (matchMedia("(hover: none) and (pointer: coarse)").matches && Math.min(screen.width, screen.height) > 500) tellTheBar();
}

/** Tablets: Safari's bar takes the colour of what lies at the top of the article, its red or its paper (src/barColour.js): through the home page
 *  that has it in a frame, or by its own page's background. The article runs into it over a short way (article.css, .has-bar). */
function tellTheBar() {
  const RED = [216, 19, 42], PAPER = [236, 230, 219], root = document.documentElement;
  const bands = [".hero-band", ".dock"], end = document.querySelector<HTMLElement>(".end");
  let at: number[][] = [], shown = "";
  const measure = furthest(() => {
    at = bands.flatMap((s) => [...document.querySelectorAll(s)]).map((el) => { const r = el.getBoundingClientRect(); return [r.top + window.scrollY, r.bottom + window.scrollY]; });
    return document.documentElement.scrollHeight - 2 * window.innerHeight;
  });
  const sync = () => {
    // (The last page comes in from the side: once it has half of the screen.)
    const y = window.scrollY + 1, last = y > measure() && !!end && end.getBoundingClientRect().left < window.innerWidth / 2;
    const want = last || at.some(([a, b]) => a <= y && b > y) ? RED : PAPER;
    if (String(want) === shown) return;
    shown = String(want);
    root.style.setProperty("--bar", `rgb(${barShows(want).join(" ")})`);
    if (framed) window.parent.__barColour?.(want); else root.style.backgroundColor = `rgb(${want.join(" ")})`;
  };
  root.classList.add("has-bar");
  sync();
  let rest = 0; // (what slides sideways gets there a moment after the scroll)
  window.addEventListener("scroll", () => { sync(); clearTimeout(rest); rest = window.setTimeout(sync, 160); }, { passive: true });
}
