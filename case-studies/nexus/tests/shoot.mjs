// Screenshots of the built article for comparison with the reference photos.
// Usage: node tests/shoot.mjs <outDir> [--reduced] [--width 1440 --height 900] [--only label,label] [--at y1,y2 (in vh)]
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const out = resolve(args[0] ?? "shots");
const flag = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const reduced = args.includes("--reduced");
const W = Number(flag("--width", 1440)), H = Number(flag("--height", 900));
const only = flag("--only", "")?.split(",").filter(Boolean) ?? [];
const at = flag("--at", "")?.split(",").filter(Boolean).map(Number) ?? [];
// --pin "01 Pivot:0.1,0.3;06 Pivot:0.5" -> y = top + f * (height - vh)
const pins = (flag("--pin", "") ?? "").split(";").filter(Boolean).map((p) => {
  const [l, fs] = p.split(":");
  return { l, fs: fs.split(",").map(Number) };
});

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try {
    const body = await readFile(join(root, p));
    res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
page.on("console", (m) => m.type() === "error" && console.log("CONSOLE:", m.text()));
await page.goto(`http://localhost:${port}/nexus/${reduced ? "?motion=reduced" : ""}`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);

const evalJs = flag("--eval", "");
const shoot = async (name, y) => {
  await page.evaluate((y) => window.scrollTo(0, y), y);
  if (evalJs) { await page.waitForTimeout(300); await page.evaluate(evalJs); }
  await page.waitForTimeout(Number(flag("--wait", reduced ? 250 : 900)));
  await page.screenshot({ path: join(out, `${name}.png`) });
};

if (pins.length) {
  for (const { l, fs } of pins) {
    const g = await page.evaluate((l) => {
      const el = document.querySelector(`[data-screen-label="${l}"]`);
      return { top: el.getBoundingClientRect().top + scrollY, h: el.offsetHeight };
    }, l);
    for (const f of fs) await shoot(`pin-${l.replace(/\W+/g, "_")}-${f}`, g.top + f * (g.h - H));
  }
} else if (at.length) {
  for (const v of at) await shoot(`at-${String(v).padStart(5, "0")}vh`, (v / 100) * H);
} else {
  const blocks = await page.evaluate(() =>
    [...document.querySelectorAll("[data-screen-label]")].map((el) => ({
      label: el.getAttribute("data-screen-label"),
      top: el.getBoundingClientRect().top + scrollY,
      h: el.offsetHeight,
    })),
  );
  for (const b of blocks) console.log(`${b.label.padEnd(16)} top ${Math.round(b.top)}  height ${Math.round(b.h)} (${(b.h / H * 100).toFixed(0)}vh)`);
  let i = 0;
  for (const b of blocks) {
    if (only.length && !only.includes(b.label)) continue;
    const tiles = Math.max(1, Math.ceil(b.h / H));
    for (let t = 0; t < Math.min(tiles, 6); t++) await shoot(`${String(i).padStart(2, "0")}-${b.label.replace(/\W+/g, "_")}-${t}`, b.top + t * H);
    i++;
  }
  console.log("page height", await page.evaluate(() => document.documentElement.scrollHeight));
}
await browser.close();
server.close();
