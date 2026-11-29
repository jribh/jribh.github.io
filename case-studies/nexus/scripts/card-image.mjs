// Renders the portfolio card's picture from the real hero demo (image preset), at 2x.
// Usage (after `npm run build`): node scripts/card-image.mjs <out.jpg>
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const out = resolve(process.argv[2] ?? "../../src/assets/nexus-card-demo.jpg");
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

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`http://localhost:${server.address().port}/nexus/?motion=reduced`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(800);
// The picture only: no corner marks, no fixed frame or back link.
await page.addStyleTag({ content: ".corner, .frame-line, .frame-label, .rail, .back-link { display: none !important; } .hero-frame .framed { border-color: #ECE6DB !important; }" });
const frame = page.locator(".hero-frame .framed");
await frame.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await frame.screenshot({ path: out, type: "jpeg", quality: 88 });
console.log("wrote", out);
await browser.close();
server.close();
