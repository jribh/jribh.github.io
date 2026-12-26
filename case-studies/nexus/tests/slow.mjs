// The article on a slow line and under a finger: it can be read, scrolled and left before its scripts and fonts are in.
// Usage: node tests/slow.mjs (needs a root `npm run build`)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const HOST = `<script>got = []; addEventListener("message", (e) => got.push(e.data))</script><iframe style="width:390px;height:690px" src="/nexus/index.html"></iframe>`;
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/project-details-axis.html") { res.writeHead(200, { "content-type": "text/html" }); res.end("<title>Axis</title>"); return; }
  if (p === "/host.html") { res.writeHead(200, { "content-type": "text/html" }); res.end(HOST); return; }
  let body;
  try { body = await readFile(join(root, p)); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[extname(p)] ?? "" });
  res.end(body);
}).listen(0);
const at = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
let fails = 0;
const check = (name, ok, more = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name} ${more}`); if (!ok) fails++; };
const never = () => new Promise(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Scripts and fonts that never come.
{
  const page = await browser.newPage({ viewport: { width: 393, height: 695 } });
  const asked = [];
  await page.route("**/nexus/assets/*", (r) => { const u = r.request().url(); asked.push(u); return /\.(js|woff2?)$/.test(u) ? never() : r.continue(); });
  page.goto(`${at}/host.html`).catch(() => {});
  await page.waitForFunction(() => window.got?.length, null, { timeout: 8000 }).catch(() => {});
  const types = () => page.evaluate(() => got.map((m) => m.type));
  check("in the home page's frame, ready comes without them", (await types()).includes("portfolio:ready"));
  const article = page.frames()[1];
  const outlines = await article.evaluate(() => [...document.querySelectorAll("[data-demo]")].filter((e) => !getComputedStyle(e, "::before").backgroundImage.startsWith('url("data:')).map((e) => e.dataset.demo));
  check("every demo has its outline, from the stylesheet itself", !outlines.length && !asked.some((u) => u.endsWith(".svg")), outlines.join());
  const wide = await article.evaluate(() => {
    const range = document.createRange();
    return [...document.querySelectorAll(".hero-title > span, .h2 > span, .line")].filter((e) => { range.selectNodeContents(e); return !e.closest(".strip-track") && range.getBoundingClientRect().width > innerWidth; }).map((e) => e.textContent);
  });
  check("no title runs off the screen in the stand-in fonts", !wide.length, wide.join(" | "));
  // (Last: where they don't, the frame goes off to the home page.)
  await article.evaluate(() => { document.querySelector("[data-back]").click(); document.querySelector("[data-next]").click(); });
  await sleep(200);
  const said = await types();
  check('"All projects" and "Next project" work', said.includes("portfolio:close") && said.includes("portfolio:open"));
  await page.close();
}

// The same two links with everything loaded, and before even the page's own script.
for (const early of [false, true]) {
  const page = await browser.newPage({ viewport: { width: 393, height: 695 } });
  if (early) await page.route("**/nexus/index.html", async (r) => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/<script>(?:(?!<\/script>)[^])*GRACE[^]*?<\/script>/, "") }); });
  await page.goto(`${at}/host.html`, { waitUntil: "load" });
  await sleep(500);
  await page.evaluate(() => { window.same = true; });
  const article = page.frames()[1], next = '[data-next]';
  if (early) {
    await Promise.all([page.waitForURL("**/project-details-axis.html", { timeout: 4000 }).catch(() => {}), article.evaluate((s) => document.querySelector(s).click(), next)]);
    check("a tap before the page's own script leaves the frame", page.url().endsWith("/project-details-axis.html"), page.url());
  } else {
    await article.click("[data-back]");
    await article.evaluate((s) => document.querySelector(s).click(), next);
    await sleep(600);
    const said = await page.evaluate(() => window.same && got.map((m) => m.type).filter((t) => t !== "portfolio:ready").join());
    check("with everything loaded the home page is asked, and nothing reloads", said === "portfolio:close,portfolio:open" && article.url().endsWith("/nexus/index.html"), String(said));
  }
  await page.close();
}

// Scripts that arrive in the middle of a flick.
{
  const page = await browser.newPage({ viewport: { width: 393, height: 695 } });
  await page.addInitScript(() => { delete window.requestIdleCallback; }); // (Safari has none, so it comes to building sooner.)
  let come;
  const now = new Promise((r) => { come = r; });
  await page.route("**/nexus/assets/*.js", async (r) => { await now; r.continue(); });
  await page.goto(`${at}/nexus/index.html`, { waitUntil: "commit" });
  await page.waitForSelector(".slider");
  await sleep(400);
  const moving = page.evaluate(() => new Promise((done) => {
    const built = [];
    let on = true;
    new MutationObserver((ms) => { for (const m of ms) if (on) built.push(m.target.dataset.demo); }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-built"] });
    const t0 = performance.now();
    const step = (t) => { scrollBy(0, 38); if (t - t0 < 1500) requestAnimationFrame(step); else { on = false; done({ y: scrollY, built }); } };
    requestAnimationFrame(step);
  }));
  await sleep(350);
  come();
  const flick = await moving;
  check("no demo is built while they arrive in a flick", !flick.built.length && flick.y > 2000, `${Math.round(flick.y)}px ${flick.built.join()}`);
  await sleep(1500);
  const empty = await page.evaluate(() => [...document.querySelectorAll("[data-demo]")].filter((e) => { const r = e.parentElement.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && !e.dataset.built; }).length + (document.querySelector("[data-built]") ? 0 : 100));
  check("and they are once it rests", empty === 0);
  await page.close();
}

// A finger on a before/after picture.
{
  const context = await browser.newContext({ viewport: { width: 393, height: 695 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${at}/nexus/index.html`);
  const centre = async () => { await page.evaluate(() => document.querySelector(".slider").scrollIntoView({ block: "center" })); await sleep(500); };
  const state = () => page.evaluate(() => { const s = document.querySelector(".slider"), r = s.getBoundingClientRect(); return { y: scrollY, x: parseFloat(s.style.getPropertyValue("--x")), top: r.top + r.height / 2, left: r.left, width: r.width }; });
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const drag = async (x0, y0, x1, y1) => {
    await touch("touchStart", x0, y0);
    for (let i = 1; i <= 10; i++) { await touch("touchMove", x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10); await sleep(16); }
    await touch("touchEnd");
    await sleep(400);
  };
  await sleep(500);
  await centre();
  let a = await state();
  await drag(a.left + a.width * 0.7, a.top, a.left + a.width * 0.7, a.top - 250);
  let b = await state();
  check("a swipe up on it scrolls the page", b.y - a.y > 150, `${Math.round(a.y)} -> ${Math.round(b.y)}`);
  await centre();
  a = await state();
  await drag(a.left + a.width * 0.3, a.top, a.left + a.width * 0.8, a.top + 8);
  b = await state();
  check("a drag sideways moves the split, not the page", Math.abs(b.x - 80) < 3 && Math.abs(b.y - a.y) < 3, `${Math.round(b.x)}%`);
}

console.log(fails ? `${fails} failed` : "all checks passed");
await browser.close();
server.close();
process.exit(fails ? 1 : 0);
