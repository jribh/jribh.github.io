// The cards' and banners' grain (src/assets/grain.webp; styles.css, --grain-tile): node tools/grain/make.mjs
//   npm i --no-save sharp
// The same noise as the scene's (effects/glassGLSL.js, GRAIN), as a tile laid on plainly: black specks and white ones, each as
// strong as its alpha. A blend mode would do it like the scene does, but costs shaders and a pass of its own. A white speck counts
// most on dark, a black one on light, so with the white ones at well under half the black ones' strength (WHITE, BLACK) the solid darks
// stay quiet and the grain comes up with the light, as in the scene. Seven strengths each are plenty, and keep the file small.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SIZE = 256, WHITE = 0.0288, BLACK = 0.0772, STEPS = 4;
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/assets/grain.webp');
let seed = 7;
const random = () => { // (mulberry32: the same tile every time)
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const px = new Uint8Array(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) {
  const r = random() * 2 - 1, white = r > 0, a = Math.round(Math.abs(r) * STEPS) / STEPS;
  px.fill(white ? 255 : 0, i * 4, i * 4 + 3);
  px[i * 4 + 3] = Math.round(a * (white ? WHITE : BLACK) * 255);
}
const info = await sharp(px, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ lossless: true, effort: 6 }).toFile(file);
const back = await sharp(file).ensureAlpha().raw().toBuffer();
let off = 0; for (let i = 0; i < px.length; i++) if (px[i | 3] && Math.abs(px[i] - back[i]) > 1) off++;
console.log(`grain.webp ${SIZE}x${SIZE} ${(info.size / 1000).toFixed(1)} kB${off ? `, ${off} values changed by the file!` : ''}`);
