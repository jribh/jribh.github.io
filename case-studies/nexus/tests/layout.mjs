// layout.md §9 / structure.md §3 checks on the built article.
// Usage (after `npm run build`): node tests/layout.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  let body;
  try { body = await readFile(join(root, p)); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" });
  res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/nexus/`;
const browser = await chromium.launch();
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) fails++; };

const LABELS = ["00 Hero", "00 Intro", "01 Problem", "01 Pivot", "02 Approach", "03 My role", "04 Research", "05 Research", "06 Research", "06 Pivot",
  "07 Design", "08 Design", "09 Design", "10 Design", "11 Design", "12 Design", "13 Design", "14 Testing", "15 Handover", "16 Impact", "17 Future scope", "18 Learnings", "19 End"];
const PINNED = { "01 Pivot": 280, "06 Research": 300, "06 Pivot": 250, "18 Learnings": 500, "08 Design": 200, "09 Design": 200, "10 Design": 200 };

for (const [w, h] of [[1440, 900], [390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const t = document.querySelector(".hero-title");
    const lineH = parseFloat(getComputedStyle(t).lineHeight);
    const band = document.querySelector(".hero-band").getBoundingClientRect();
    const frame = document.querySelector(".hero-frame .framed").getBoundingClientRect();
    return {
      labels: [...document.querySelectorAll("[data-screen-label]")].map((e) => e.getAttribute("data-screen-label")),
      heights: Object.fromEntries([...document.querySelectorAll("[data-screen-label]")].map((e) => [e.getAttribute("data-screen-label"), e.offsetHeight])),
      heroLines: Math.round(t.getBoundingClientRect().height / lineH),
      sideways: document.documentElement.scrollWidth - innerWidth,
      bandEnd: band.bottom, heroBottom: document.querySelector(".hero").getBoundingClientRect().bottom, frameW: document.querySelector(".hero-frame").offsetWidth,
    };
  });
  const tag = `[${w}×${h}]`;
  check(`${tag} hero title on 4 lines`, r.heroLines === 4);
  check(`${tag} nothing scrolls sideways (${r.sideways}px)`, r.sideways <= 0);
  if (w === 1440) {
    check(`${tag} screen labels in order`, JSON.stringify(r.labels) === JSON.stringify(LABELS));
    for (const [l, vh] of Object.entries(PINNED)) check(`${tag} ${l} is ${vh}vh`, Math.abs(r.heights[l] - (vh / 100) * h) <= 1);
    // layout.md §6: bottom: calc(min(1120px, 100vw − 2·gutter) × .27 + 10px), from the header's bottom (layout sizes, not the rising frame).
    const expected = r.heroBottom - (r.frameW * 0.27 + 10);
    check(`${tag} hero band ends where its formula says (${Math.round(r.bandEnd)} vs ${Math.round(expected)})`, Math.abs(r.bandEnd - expected) <= 2);
  }
  if (w === 1440) {
    // Article class names must not collide with Tailwind utilities ('ring' and 'container' once did).
    const c = await page.evaluate(() => ({ shadows: [...document.querySelectorAll('.step .node, .rail .halo')].map((e) => getComputedStyle(e).boxShadow), width: Math.max(...[...document.querySelectorAll('.ch-wrap')].map((e) => e.offsetWidth)) }));
    check(`${tag} no stray outline on chain or rail circles`, c.shadows.length > 0 && c.shadows.every((x) => x === 'none'));
    check(`${tag} chapter column is 1240px (${c.width})`, c.width === 1240);
  }
  await page.close();
}

// Strips (motion on): a card's vertical line stays visible left of its big number at every point of the scroll.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  for (const label of ["06 Research", "18 Learnings"]) {
    const g = await page.evaluate((l) => { const el = document.querySelector(`[data-screen-label="${l}"]`); return { top: el.getBoundingClientRect().top + scrollY, h: el.offsetHeight }; }, label);
    let worst = Infinity;
    for (let f = 0; f <= 1.0001; f += 0.02) {
      await page.evaluate((y) => scrollTo(0, y), g.top + f * (g.h - 900));
      await page.waitForTimeout(60);
      const gaps = await page.evaluate((l) =>
        [...document.querySelector(`[data-screen-label="${l}"]`).querySelectorAll("[data-ap]")].map((card) => {
          const n = card.querySelector("[data-ax]");
          const c = card.getBoundingClientRect();
          return c.right < 0 || c.left > innerWidth ? Infinity : n.getBoundingClientRect().left - c.left;
        }), label);
      worst = Math.min(worst, ...gaps);
    }
    check(`[1440×900] ${label}: line always visible left of the number (closest ${Math.round(worst)}px)`, worst >= 8);
  }
  await page.close();
}

// With scripts off, all the text shows (structure.md §3).
const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
const nojs = await ctx.newPage();
await nojs.goto(url, { waitUntil: "load" });
const text = await nojs.evaluate(() => document.body.innerText);
for (const s of ["COMPLETE REVAMP OF", "Users had to ask:", "Keep scrolling", "Thanks for", "Back to top"]) check(`no-JS shows "${s}"`, text.toLowerCase().includes(s.toLowerCase()));
await ctx.close();

console.log(fails ? `${fails} check(s) failed` : "all checks passed");
await browser.close();
server.close();
process.exit(fails ? 1 : 0);
