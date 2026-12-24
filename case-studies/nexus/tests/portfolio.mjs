// End-to-end check in the built portfolio: the Nexus card is first under Case studies, opens /nexus/
// through the site's own click handler (page transition, then a normal page load), and the article's
// back link returns to the card.
// Usage (after the root `npm run build`): node tests/portfolio.mjs <outDir> [--mobile]
//
// Note: the home page scrolls a transformed container behind a WebGL scene, which runs at a few fps under
// headless software GL. So the card is photographed pinned to the viewport (in the page's own CSS), and the
// return-to-card check reads the scroll target the router sets rather than waiting for the scroll to land.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const out = resolve(process.argv[2] ?? "portfolio-shots");
const mobile = process.argv.includes("--mobile");
const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  let body;
  try { body = await readFile(join(root, p)); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" });
  res.end(body);
}).listen(0);
const base = `http://localhost:${server.address().port}`;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const models = [];
page.on("request", (r) => { if (/\.glb(\?|$)/.test(r.url())) models.push(r.url()); });
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) fails++; };

await page.goto(`${base}/`, { waitUntil: "load" });
await page.waitForTimeout(6000);
const cards = ".work-cards a.work-card-link";
const hrefs = await page.$$eval(cards, (as) => as.map((a) => a.getAttribute("href")));
check("Nexus card is first under Case studies", hrefs[0] === "nexus/" && /^project-details-axis\.html?$/.test(hrefs[1]));

if (mobile) {
  // Phones: the same page, the head as footage in place of the 3D scene (src/phone/).
  check("the head is footage, the 3D model isn't loaded", (await page.evaluate(() => !!window.__phoneScene)) && models.length === 0);
  check("the contact form is on the page, open", await page.evaluate(() => { const f = document.querySelector("#contact .contact-form"); return !!f && !f.closest("details") && f.getBoundingClientRect().height > 200; }));
  check("the page is no wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
}

const card = page.locator(cards).first();
if (mobile) {
  // Touch devices scroll natively.
  await card.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(1200);
  const box = await card.boundingBox();
  await page.screenshot({ path: join(out, "card-mobile.png"), clip: { x: box.x, y: Math.max(0, box.y), width: box.width, height: Math.min(box.height, 800) } });
} else {
  // Desktop scrolls a transformed container under a WebGL scene; photograph the card's markup on a blank
  // page that loads the site's own built stylesheets, inside the same .work-cards wrapper.
  // Cards start hidden until revealed on scroll (workCardsAnimation.js); photograph the revealed state.
  const html = await card.evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll("[style]").forEach((n) => n.removeAttribute("style")); c.removeAttribute("style"); return c.outerHTML; });
  const css = await page.$$eval('link[rel="stylesheet"]', (ls) => ls.map((l) => l.href));
  const width = await card.evaluate((el) => el.getBoundingClientRect().width);
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p2.setContent(
    `<!doctype html><html><head><base href="${base}/">${css.map((h) => `<link rel="stylesheet" href="${h}">`).join("")}</head>` +
      `<body style="margin:0;background:#010101"><div class="work-cards" style="width:${width}px;margin:40px auto;padding:0">${html}</div></body></html>`,
    { waitUntil: "networkidle" },
  );
  await p2.evaluate(() => document.fonts.ready);
  await p2.locator("a.work-card-link").screenshot({ path: join(out, "card.png") });
  // Hover state too.
  await p2.locator("a.work-card-link").hover();
  await p2.waitForTimeout(700);
  await p2.locator("a.work-card-link").screenshot({ path: join(out, "card-hover.png") });
  await p2.close();
}

// Marks this page load, to prove the home page is never reloaded.
await page.evaluate(() => { window.__sameLoad = true; });
if (!mobile) await page.evaluate(() => { const ss = window.smoothScroll; ss.scrollTarget = ss.scrollCurrent = 4100; });
const before = await page.evaluate((mobile) => (mobile ? scrollY : window.smoothScroll?.scrollTarget ?? scrollY), mobile);
await card.evaluate((el) => el.click());
await page.waitForURL(/\/nexus$/, { timeout: 40000 });
const article = page.frameLocator("iframe.project-overlay-frame");
await article.locator("h1.hero-title").waitFor({ timeout: 40000 });
check("clicking the card opens the article over the home page", await page.evaluate(() => window.__sameLoad === true));
check("article rendered", /complete revamp/i.test(await article.locator("h1.hero-title").innerText()));
// Touch devices get no custom cursor (src/cursor.js).
check(mobile ? "article has no cursor on touch" : "article has the cursor", (await article.locator(".custom-cursor").count()) === (mobile ? 0 : 1));
await page.waitForTimeout(6000);
await page.screenshot({ path: join(out, "article-open.png") });

await article.locator("[data-back]").evaluate((el) => el.click());
await page.waitForFunction(() => !document.body.classList.contains("project-overlay-open"), null, { timeout: 40000 });
await page.waitForTimeout(4000);
check("back link closes without reloading the home page", await page.evaluate(() => window.__sameLoad === true));
const after = await page.evaluate((mobile) => (mobile ? scrollY : window.smoothScroll?.scrollTarget ?? scrollY), mobile);
if (mobile) {
  check(`scroll position kept (${Math.round(before)} -> ${Math.round(after)})`, Math.abs(after - before) < 2);
  await page.screenshot({ path: join(out, "back-mobile.png") });
} else {
  check(`scroll position kept (${Math.round(before)} -> ${Math.round(after)})`, Math.abs(after - before) < 2);
}

console.log(errors.length ? `page errors: ${[...new Set(errors)].join(" | ")}` : "no page errors");
console.log(fails ? `${fails} check(s) failed` : "all checks passed");
await browser.close();
server.close();
