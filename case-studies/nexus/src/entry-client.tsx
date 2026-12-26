import "@fontsource/anton/400.css";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/archivo/wdth-italic.css";
import "./styles/index.css";
import "../../../src/cursor.css";
import "./styles/cursor.css";
import { hydrate, render } from "preact";
import { Article } from "./article/Article";
import { startEffects } from "./article/effects";
import { mountDemos } from "./nexus/demos";
import { shown, startPortfolioShell } from "./portfolio";

const root = document.getElementById("app")!;
// Pre-rendered in production (text shows before scripts run); plain render in dev.
if (root.firstElementChild) hydrate(<Article />, root);
else render(<Article />, root);
startEffects();
mountDemos(shown);
startPortfolioShell();
