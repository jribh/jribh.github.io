// The Axis and Enterprise cards' pictures (src/assets/cards/), a piece for each part that moves, from their drawings (axis.svg and
// enterprise.svg here, the Figma exports). index.htm puts the pieces back together in an SVG of the same shape, and src/workCardArt.js
// and styles.css move them. Drawn as SVG in the page, their gradients, strokes, blurs and masks had Chrome build some thirty shaders
// as the cards scrolled in, which held a first visitor's page still for a second in all.
//
//   node tools/cards/render.mjs [axis|enterprise]      (CHROMIUM: the path of a browser to use)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const { chromium } = createRequire(path.join(root, 'case-studies/nexus/package.json'))('playwright');
const out = path.join(root, 'src/assets/cards');
const CARD = [0, 0, 1899, 700];

// name: [what it shows (selectors), its box in the drawing's units (left, top, width, height), px per unit, quality (1: lossless),
//        the ground it stands on, if it is solid]
const PIECES = {
  axis: {
    'rings-far': ['.axis-ring:nth-child(-n+5)', CARD, 1.5, 1], // (the five outer rings: they swell as one)
    'ring-4': ['.axis-ring:nth-child(6)', [120, 60, 588, 586], 2, 1],
    'ring-3': ['.axis-ring:nth-child(7)', [195, 129, 443, 443], 2, 1],
    'ring-2': ['.axis-ring:nth-child(8)', [246, 179, 342, 342], 2, 1],
    'ring-1': ['.axis-ring:nth-child(9)', [286, 219, 262, 262], 2, 1],
    'ring-0': ['.axis-ring:nth-child(10)', [314, 247, 206, 206], 2, 1],
    rings: ['.axis-ring', CARD, 1.5, 1, '#080300'], // (all of them on the card's own ground, for tablets, where they don't swell: src/workCardArt.js)
    hair: ['.axis-mark__hair', [288, 221, 258, 258], 2, 1],
    'cap-t': ['.axis-cap--t', [400, 202, 34, 26], 3, 1],
    'cap-b': ['.axis-cap--b', [400, 470, 34, 9], 3, 1],
    'cap-r': ['.axis-cap--r', [538, 333, 26, 34], 3, 1],
    'cap-l': ['.axis-cap--l', [287, 333, 9, 34], 3, 1],
    plus: ['.axis-plus', [250, 183, 335, 334], 2, 1],
    logo: ['.axis-logo', [311, 244, 212, 212], 2, 0.92],
    progress: ['.axis-progress', [1012, 127, 260, 19], 2, 1],
    select: ['.axis-select', [1413, 151, 296, 60], 2, 1],
    input: ['.axis-input', [1160, 504, 285, 60], 2, 1],
    slider: ['.axis-slider', [778, 564, 208, 41], 2, 1],
  },
  enterprise: {
    back: ['.ent-back, .ent-glow--b, .ent-glow--t', CARD, 1, 0.92],
    'glow-c': ['.ent-glow--c', [-236, -273, 1246, 1246], 0.25, 1],
    grid: ['.ent-grid', [20, 104, 660, 492], 1, 1],
    area: ['.ent-area', [-7, 215, 654, 306], 1.5, 0.85],
    step: ['.ent-step', [-7, 400, 652, 122], 2, 1],
    line: ['.ent-line', [-7, 215, 654, 297], 2, 1],
    proj: ['.ent-proj', [641, 331, 103, 75], 2, 1],
    'proj-line': ['.ent-proj-line', [641, 117, 107, 108], 2, 1],
    cursor: ['.ent-cursor', [642, 104, 6, 492], 2, 1],
    dot: ['.ent-dot', [566, 142, 158, 158], 2, 0.95],
    range: ['.ent-range', [215, 590, 330, 36], 2, 1],
  },
};

const only = process.argv[2];
const browser = await chromium.launch({ args: ['--force-color-profile=srgb'], executablePath: process.env.CHROMIUM });
const page = await (await browser.newContext({ viewport: { width: 2900, height: 1300 } })).newPage();
fs.mkdirSync(out, { recursive: true });
for (const [card, pieces] of Object.entries(PIECES)) {
  if (only && only !== card) continue;
  const svg = fs.readFileSync(path.join(here, `${card}.svg`), 'utf8').replace('<rect width="1899" height="700" fill="url(#enbg)"/>', '<rect class="ent-back" width="1899" height="700" fill="url(#enbg)"/>');
  for (const [name, [what, [x, y, w, h], scale, quality, ground = 'none']] of Object.entries(pieces)) {
    const W = Math.round(w * scale), H = Math.round(h * scale);
    // (A part's own opacity stays in the page, which animates it.)
    await page.setContent(`<style>body{margin:0;background:${ground}}svg{display:block}svg *{visibility:hidden}svg defs, svg defs *{visibility:visible}</style>${svg}`);
    await page.evaluate(([what, box, W, H]) => {
      const svg = document.querySelector('svg');
      svg.setAttribute('viewBox', box.join(' ')); svg.setAttribute('width', W); svg.setAttribute('height', H);
      for (const el of document.querySelectorAll(what)) { for (const e of [el, ...el.querySelectorAll('*')]) e.style.visibility = 'visible'; if (el.getAttribute('opacity')) el.setAttribute('opacity', 1); }
    }, [what, [x, y, w, h], W, H]);
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } });
    const webp = await page.evaluate(async ([b, q, solid]) => {
      const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d', { alpha: !solid }).drawImage(i, 0, 0);
      return c.toDataURL('image/webp', q).split(',')[1];
    }, [png.toString('base64'), quality, ground !== 'none']);
    const file = path.join(out, `${card}-${name}.webp`);
    fs.writeFileSync(file, Buffer.from(webp, 'base64'));
    console.log(`${card}-${name}  ${W}x${H}  ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
  }
}
await browser.close();
