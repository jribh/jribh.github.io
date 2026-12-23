// The phones' page's pictures, at the size phones show them: node tools/phone/pictures.mjs
// The photos come from the desktop's (three to six times more pixels than a phone has for them). The two posters' line drawings
// become pictures too: as SVGs they were drawn shape by shape as they scrolled in, which held the scroll still for a third of
// a second the first time (their gradients and strokes each need a GPU program of their own).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(root, 'case-studies/nexus/package.json'))('playwright');
const from = path.join(root, 'src/assets'), to = path.join(root, 'src/assets/phone');
const LIST = [ // file, the size it is made (width or height), quality
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`big-cat-${n}.jpg`, { w: 660 }, 0.8]),
  ['tata_neu_image.jpg', { h: 900 }, 0.8], ['song-lyrics-image.jpg', { h: 900 }, 0.8], ['remote-touch-image.jpg', { h: 1050 }, 0.82],
  ['nexus-card-demo.jpg', { w: 1800 }, 0.86],
  ['axis-mobile-image.svg', { w: 1640 }, 0.9], ['enterprise-mobile-image.svg', { w: 1800 }, 0.9],
];
const browser = await chromium.launch(), page = await browser.newPage();
let was = 0, is = 0;
for (const [file, size, quality] of LIST) {
  const src = fs.readFileSync(path.join(from, file));
  const url = `data:${file.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg'};base64,${src.toString('base64')}`;
  const out = await page.evaluate(async ({ url, size, quality }) => {
    const img = new Image(); img.src = url; await img.decode();
    const k = size.w ? size.w / img.naturalWidth : size.h / img.naturalHeight;
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, c.width, c.height);
    return { size: `${c.width}x${c.height}`, data: c.toDataURL('image/webp', quality).split(',')[1] };
  }, { url, size, quality });
  const data = Buffer.from(out.data, 'base64');
  fs.writeFileSync(path.join(to, file.replace(/\.\w+$/, '.webp')), data);
  was += src.length; is += data.length;
  console.log(file.padEnd(30), out.size, `${(src.length / 1024).toFixed(0)} -> ${(data.length / 1024).toFixed(0)} KB`);
}
console.log(`${(was / 1048576).toFixed(2)} -> ${(is / 1048576).toFixed(2)} MB`);
await browser.close();
