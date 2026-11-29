// Drives the live hero demo (demo.md §10 check): every interaction works and nothing moves the page.
// Usage: node tests/hero.mjs <outDir>
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const out = resolve(process.argv[2] ?? "hero-shots");
const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  let body;
  try { body = await readFile(join(root, p)); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[extname(p)] ?? "" });
  res.end(body);
}).listen(0);

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://localhost:${server.address().port}/nexus/`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
const hero = page.locator('[data-demo="HeroDemo"]');
const title = () => hero.locator('[data-widget] header').first().innerText();
const scrollY = () => page.evaluate(() => scrollY);
let fails = 0;
const check = async (name, cond) => { const ok = await cond; console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) fails++; };

await check("initial title", (await title()) === "Sum (Profits), Count (Sales) compared across Date");
await hero.locator('[data-field="country"]').click();
await check("ticking Country adds it to the title", (await title()).includes("compared across Date, Country"));
await hero.locator('[data-field="country"]').click();
await check("unticking restores the title", (await title()) === "Sum (Profits), Count (Sales) compared across Date");

await hero.getByRole("button", { name: "Line chart" }).click();
await check("chart-type strip switches to a line", (await hero.locator("svg path[stroke-width='2']").count()) > 0);
await hero.getByRole("button", { name: "Bar chart" }).click();

const y0 = await scrollY();
await hero.getByRole("button", { name: "Dashboard filters" }).click();
await page.waitForTimeout(200);
await check("dashboard filter popover opens", await hero.getByText("Search fields and values").count().then(() => hero.locator('input[placeholder="Search fields and values"]').isVisible()));
await hero.locator('input[placeholder="Search fields and values"]').fill("Mumbai");
await page.waitForTimeout(100);
await check("value-first search marks Location*", (await hero.locator('[role="dialog"]').innerText()).includes("Location*"));
await check("opening the popover did not move the page", (await scrollY()) === y0);
await page.keyboard.press("Escape");
await check("Escape closes it", !(await hero.locator('input[placeholder="Search fields and values"]').isVisible()));

await hero.locator('[data-chip$="f2"]').first().click();
await page.waitForTimeout(150);
await check("Fund chip opens its value list with counts", /Alpha \(\d+\)/.test((await hero.locator('[role="dialog"]').innerText()).replace(/\n/g, " ")));
await hero.getByRole("button", { name: "Cancel" }).click();

await hero.getByRole("button", { name: "Remove Gamma filter" }).first().click();
await check("removing the Gamma chip removes the filter everywhere", (await hero.locator('[data-chip="w1f3"]').count()) === 0);

await hero.getByRole("button", { name: "Ask AI" }).last().click();
await check("rail switches to Ask AI", (await hero.innerText()).includes("Ask for a chart, a whole dashboard"));
await hero.getByRole("button", { name: "Data" }).last().click();

await hero.getByRole("button", { name: "New chart" }).click();
await check("New chart adds a widget", (await hero.locator("[data-widget]").count()) === 2);
await hero.getByRole("button", { name: "New page" }).click();
await check("+ adds Page 2 and switches to it", (await hero.locator('[data-layer="page-row"] h2').innerText()) === "Page 2");
await hero.getByRole("button", { name: "Page 1" }).click();
await check("switching back to Page 1", (await hero.locator('[data-layer="page-row"] h2').innerText()) === "Page 1");
await check("page never scrolled", (await scrollY()) === y0);
await hero.screenshot({ path: join(out, "hero-after.png") });

console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
console.log(fails ? `${fails} check(s) failed` : "all checks passed");
await browser.close();
server.close();
process.exit(fails ? 1 : 0);
