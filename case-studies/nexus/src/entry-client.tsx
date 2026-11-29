import "@fontsource/anton/400.css";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/archivo/wdth-italic.css";
import "./styles/keyframes.css";
import "./styles/article.css";
import { hydrate, render } from "preact";
import { Article } from "./article/Article";
import { startEffects } from "./article/effects";

const root = document.getElementById("app")!;
// Pre-rendered in production (text shows before scripts run); plain render in dev.
if (root.firstElementChild) hydrate(<Article />, root);
else render(<Article />, root);
startEffects();
