import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { extname, join, resolve } from "node:path"; import { fileURLToPath } from "node:url"; import { chromium } from "playwright";
const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dist");
const server = createServer(async (req, res) => { let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html"; let b; try { b = await readFile(join(root, p)); } catch { res.writeHead(404); res.end(); return; } res.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[extname(p)] ?? "application/octet-stream" }); res.end(b); }).listen(0);
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
for (const key of ["axis", "nexus"]) {
  await page.goto(`http://localhost:${server.address().port}/#project=${key}`, { waitUntil: "load" });
  for (const t of [3000, 6000, 12000]) {
    await page.waitForTimeout(t === 3000 ? 3000 : 3000 * (t / 6000));
    console.log(key, t, JSON.stringify(await page.evaluate((key) => { const el = document.querySelector(key === "nexus" ? 'a.work-card-link[href="nexus/"]' : `a.work-card-link[href*="${key}"]`); return { top: Math.round(el.getBoundingClientRect().top), scrollY, overflow: getComputedStyle(document.body).overflow + "/" + getComputedStyle(document.documentElement).overflow, touch: window.smoothScroll?.isTouchDevice }; }, key)));
  }
}
await browser.close(); server.close();
