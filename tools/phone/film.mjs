// Shoots the phones' film of the head from the real scene: src/assets/phone/*.film, cut out, with alpha.
//
//   1. a dev server of the site:  npm run start:fast
//   2. node tools/phone/film.mjs [http://localhost:1234] [--only wake,turn,dawn] [--cdp http://localhost:9333] [--out dir]
//
// It drives window.__headFilm (src/headFilm.js, loaded at ?film). Change a move here and shoot again; the page
// (src/phone/film.js, which has the format) reads the rest from the file. Needs a real GPU. --frames also writes the frames.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(root, 'case-studies/nexus/package.json'))('playwright');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; };
const site = args[0] && !args[0].startsWith('--') ? args[0] : 'http://localhost:1234';
const out = opt('out') || path.join(root, 'src/assets/phone');
const only = opt('only')?.split(',');

const SHOT = { w: 660, h: 880, ss: 2, quality: 0.5, frame: [0, 1, 24] }; // frame: its middle, foot and width, in the scene's units

const { curve, sunAt } = await import(pathToFileURL(path.join(root, 'src/phone/path.js')).href);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// The turn (the opening's scroll): away into profile, the sun up behind it (it is a disc on the page: src/phone/path.js), round to face us in the red room, then on to the other side as the dark returns.
const yaw = curve([[0, 0], [0.30, 72], [0.40, 76], [0.60, 0], [0.72, -4], [1, -52]]);
const right = curve([[0, 0], [0.16, 9], [0.36, 0], [0.50, -8], [0.62, 0], [0.86, -9], [1, -4]]);
const up = curve([[0, 0], [0.36, 5], [0.62, 0], [1, 3]]);
const REELS = {
  // Played by time, once, as the page arrives; its last frames back and forth are the blink.
  wake: { count: 9, at: (t) => ({ blink: clamp01(1 - (t - 0.35) / 0.65), exposure: 0.16 + 0.84 * clamp01((t - 0.2) / 0.7) ** 1.6, eyes: clamp01((t - 0.25) / 0.5) }) },
  blink: { count: 3, at: (t) => ({ blink: [0.45, 0.8, 1][Math.round(t * 2)] }) },
  turn: {
    count: 60,
    at: (t) => {
      const { r, y, gone } = sunAt(t);
      const irid = r <= 0 ? 0 : r >= 1.24 && gone <= 0 ? 9 : r; // (9: all of it)
      return { yaw: yaw(t), right: right(t), up: up(t), wind: 5.5 * t, time: 4 * t, irid, sunY: y, lag: 1 - clamp01(gone / 0.12), shift: gone, lamp: [-0.5 + 0.9 * t, 0.8] };
    },
  },
  // The other way from the front, for a thumb that turns the head (opening.js); the turn's first frames are the one way.
  aside: { count: 13, at: (t) => ({ yaw: -58 * t, right: -7 * Math.sin(Math.PI * t), up: 3 * t, wind: 0.9 * t }) },
  // Contact: day comes up over it as it turns to face us.
  dawn: { count: 20, at: (t) => ({ yaw: -46 * (1 - t) ** 1.6, right: -6 * (1 - t), up: 3 * (1 - t), wind: 2 + 2.4 * t, dawn: -0.45 + 2 * Math.min(1, t * 1.12) }) },
};

const launch = async () => {
  if (opt('cdp')) {
    const b = await chromium.connectOverCDP(opt('cdp'));
    return { b, p: b.contexts().flatMap((c) => c.pages()).find((x) => x.url().includes('film')), close: () => process.exit(0) };
  }
  const b = await chromium.launch({ args: ['--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'metal'), '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await p.goto(site + '/?film');
  return { b, p, close: () => b.close() };
};
const { p, close } = await launch();
await p.waitForFunction(() => window.__headFilm, null, { timeout: 90000 });
fs.mkdirSync(out, { recursive: true });
const pad = (i) => String(i).padStart(2, '0');
/** Coarse to fine: every 8th, then every 4th, 2nd and the rest. */
const coarseFirst = (n) => { const seen = new Set(); for (const step of [8, 4, 2, 1]) for (let i = 0; i < n; i += step) seen.add(i); return [...seen]; };
let total = 0;
for (const [name, reel] of Object.entries(REELS)) {
  if (only && !only.includes(name)) continue;
  const frames = [];
  for (let i = 0; i < reel.count; i++) {
    const spec = reel.at(reel.count > 1 ? i / (reel.count - 1) : 0);
    const url = await p.evaluate(([s, o]) => window.__headFilm.shoot(s, o), [spec, SHOT]);
    frames.push(Buffer.from(url.split(',')[1], 'base64'));
  }
  const order = coarseFirst(reel.count);
  const head = Buffer.from(JSON.stringify({ width: SHOT.w, height: SHOT.h, count: reel.count, order, sizes: order.map((i) => frames[i].length) }));
  const length = Buffer.alloc(4); length.writeUInt32LE(head.length);
  const file = Buffer.concat([length, head, ...order.map((i) => frames[i])]);
  fs.writeFileSync(path.join(out, name + '.film'), file);
  if (name === 'wake') fs.writeFileSync(path.join(out, 'head-first.webp'), frames[0]); // the page's first paint
  if (name === 'wake') fs.writeFileSync(path.join(out, 'head-still.webp'), frames[reel.count - 1]); // reduced motion
  if (args.includes('--frames')) { fs.mkdirSync(path.join(out, 'frames'), { recursive: true }); frames.forEach((f, i) => fs.writeFileSync(path.join(out, 'frames', `${name}-${pad(i)}.webp`), f)); }
  total += file.length;
  console.log(`${name}: ${reel.count} frames, ${(file.length / 1024).toFixed(0)} KB`);
}
console.log(`${(total / 1048576).toFixed(2)} MB in all`);
await close();
