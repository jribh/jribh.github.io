// Renders the article to HTML at build time and inserts it into the built page (demo.md §9).
import { readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = resolve(here, "../../../dist/nexus/index.html");
const ssr = resolve(here, "../.ssr/entry-server.js");
const { render } = await import(pathToFileURL(ssr).href);
const html = readFileSync(out, "utf8");
if (!html.includes("<!--app-->")) throw new Error("placeholder <!--app--> not found in built index.html");
// The first screen's two fonts, asked for with the page: the stylesheet that names them comes only after it.
const fonts = readdirSync(resolve(out, "../assets")).filter((f) => /^(anton-latin-400-normal|archivo-latin-wdth-normal)-[\w-]+\.woff2$/.test(f));
if (fonts.length !== 2) throw new Error(`expected the first screen's two fonts, found: ${fonts.join(", ")}`);
const preload = fonts.map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="./assets/${f}">`).join("");
writeFileSync(out, html.replace("</title>", `</title>${preload}`).replace("<!--app-->", render()));
rmSync(resolve(here, "../.ssr"), { recursive: true, force: true });
console.log("prerendered", out);
