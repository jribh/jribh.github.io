// Renders the article to HTML at build time and inserts it into the built page (demo.md §9).
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = resolve(here, "../../../dist/nexus/index.html");
const ssr = resolve(here, "../.ssr/entry-server.js");
const { render } = await import(pathToFileURL(ssr).href);
const html = readFileSync(out, "utf8");
if (!html.includes("<!--app-->")) throw new Error("placeholder <!--app--> not found in built index.html");
writeFileSync(out, html.replace("<!--app-->", render()));
rmSync(resolve(here, "../.ssr"), { recursive: true, force: true });
console.log("prerendered", out);
