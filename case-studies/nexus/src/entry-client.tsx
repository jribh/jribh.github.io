import "@fontsource/anton/400.css";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/archivo/wdth-italic.css";
import "./styles/index.css";
import "../../../src/cursor.css";
import "./styles/cursor.css";
import { startEffects } from "./article/effects";
import { mountDemos } from "./nexus/demos";
import { shown, startPortfolioShell } from "./portfolio";

// The article is pre-rendered, and nothing in it is Preact's to run (the effects and the demos find their own places in it), so it
// isn't hydrated: that held the page for a quarter of a second on a phone, just as a reader on a slow line had begun to scroll, and
// brought all of its text and drawings a second time. Only the dev server renders it here.
if (import.meta.env.DEV) {
  const root = document.getElementById("app")!;
  const [{ render }, { Article }] = await Promise.all([import("preact"), import("./article/Article")]);
  render(<Article />, root);
}
startEffects();
startPortfolioShell();
// (On its own, or a reader already scrolling would have it all in one go.)
await new Promise((next) => setTimeout(next));
mountDemos(shown);
document.dispatchEvent(new Event("nexus:started")); // (index.html)
