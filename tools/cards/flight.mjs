// What of Enterprise's banner travels by itself as the card opens into it (src/flight.js, src/projectArt.js): its heatmap's cells and its
// six time ranges, which are the same in the card but stand elsewhere there; and the ground under them, to lay over the banner's picture
// where that has them. Cut from the banners' drawings (tools/drawings/).
//
//   node tools/cards/flight.mjs      (CHROMIUM: the path of a browser to use)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..'), nexus = createRequire(path.join(root, 'case-studies/nexus/package.json'));
const { chromium } = nexus('playwright');
const out = path.join(root, 'src/assets/cards'), SCALE = 2;
const FULL = 'enterprise-full-banner.svg', NARROW = 'enterprise-mobile-banner.svg';
// name: [the drawing, what shows of it, its box there (left, top, width, height), quality (1: lossless)]
const PIECES = {
  'enterprise-cells': [FULL, 'cells', [1541, 466, 640, 245], 1],
  'enterprise-ranges': [FULL, 'ranges', [373, 550, 524, 36], 1],
  'enterprise-under-cells': [FULL, 'ground', [1533, 458, 655, 242], 0.9],
  'enterprise-under-ranges': [FULL, 'ground', [365, 542, 540, 52], 0.9],
  'enterprise-under-cells-narrow': [NARROW, 'ground', [935, 458, 454, 242], 0.9],
  'enterprise-under-ranges-narrow': [NARROW, 'ground', [515, 578, 376, 52], 0.9],
};

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await (await browser.newContext({ deviceScaleFactor: SCALE, viewport: { width: 2200, height: 740 } })).newPage();
for (const [name, [drawing, shows, [x, y, w, h], quality]] of Object.entries(PIECES)) {
  await page.setContent(`<style>*{margin:0} body{width:${w}px;height:${h}px;overflow:hidden;background:none} svg{position:absolute;left:${-x}px;top:${-y}px;overflow:visible}</style>${fs.readFileSync(path.join(root, 'tools/drawings', drawing), 'utf8')}`);
  await page.evaluate((shows) => {
    const svg = document.querySelector('svg'), cells = [...svg.querySelectorAll('rect[rx="13"]')], ranges = svg.querySelector('rect[rx="8"]').closest('g');
    if (!cells.length || !ranges) throw new Error('The drawing is another than this was written for');
    if (shows === 'ground') { [...cells, ranges].forEach((e) => e.remove()); return; }
    // (By themselves, on nothing: also what the drawing's edge cuts off.)
    const keep = shows === 'cells' ? cells : [ranges];
    svg.querySelectorAll('[clip-path]').forEach((e) => e.removeAttribute('clip-path'));
    const g = document.createElementNS(svg.namespaceURI, 'g');
    keep.forEach((e) => g.appendChild(e));
    [...svg.children].forEach((e) => { if (e.tagName !== 'defs') e.remove(); });
    svg.appendChild(g);
  }, shows);
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: h }, omitBackground: true });
  // (The browser's own encoder, as render.mjs has it.)
  const webp = await page.evaluate(async ([data, q]) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + data; await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight }); c.getContext('2d').drawImage(i, 0, 0);
    return c.toDataURL('image/webp', q).split(',')[1];
  }, [png.toString('base64'), quality]);
  const file = path.join(out, `${name}.webp`);
  fs.writeFileSync(file, Buffer.from(webp, 'base64'));
  console.log(`${name}.webp`, `${w * SCALE}x${h * SCALE}`, `${(fs.statSync(file).size / 1000).toFixed(1)} kB`);
}
await browser.close();
