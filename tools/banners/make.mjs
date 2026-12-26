// The project pages' photo banners (src/assets/*-banner.webp) and the three photo cards with the same grain (*-image.webp, and
// phone/*-image.webp), from the ones beside this file: the same pictures without their grain. The page lays the site's
// own over them (tools/grain), on a flat grey of the same strength (styles.css and projectArt.js, --wash).
// With it in the file each weighed 1.0 to 1.3 MB, near-lossless so as not to smear it, and on a tablet's first visit the page stood
// without its banner for three or four seconds; without it, 50 to 90 kB.
//
// The grain is grey noise laid on at a constant strength (`A`), the same on light and dark: picture = under * (1 - A) + noise * A.
// So the file is the picture with the noise taken out (just: at `KEEP` what is taken is the noise alone, no detail) and then
// (picture - A * MEAN) / (1 - A).
//
//   npm i --no-save sharp && FFMPEG=<path> node tools/banners/make.mjs     (ffmpeg on the PATH, or its path in FFMPEG)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url)), out = path.resolve(here, '../../src/assets'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banners-'));
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const A = { guardian: 0.067, remote: 0.1, song: 0.1, neu: 0.1, 'tata_neu_image.jpg': 0.08, 'remote-touch-image.jpg': 0.08, 'song-lyrics-image.jpg': 0.08 }; // (--wash in the pages: guardian's and the cards' are fainter)
const PHONE = { 'remote-touch-image.jpg': 1050, 'song-lyrics-image.jpg': 900 }; // (how high the phones' are)
const MEAN = 186, KEEP = 0.5;
const kb = (f) => `${(fs.statSync(f).size / 1000).toFixed(0)} kB`;

await Promise.all(Object.entries(A).map(async ([name, a]) => {
  const card = name.endsWith('.jpg'), from = path.join(here, card ? name : name + '.webp');
  const src = path.join(tmp, name + '.png'), clean = path.join(tmp, name + '-clean.png'), file = path.join(out, card ? name.replace('.jpg', '.webp') : name + '-banner.webp');
  await sharp(from).removeAlpha().png().toFile(src);
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', src, '-vf', `format=gbrp,nlmeans=s=${(45 * a * KEEP).toFixed(2)}:p=7:r=15`, clean]);
  const { data, info } = await sharp(clean).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, Math.round((data[i] - a * MEAN) / (1 - a))));
  await sharp(data, { raw: info }).webp({ quality: 90, smartSubsample: true, effort: 6 }).toFile(file);
  if (PHONE[name]) {
    const small = path.join(out, 'phone', name.replace('.jpg', '.webp'));
    await sharp(data, { raw: info }).resize({ height: PHONE[name] }).webp({ quality: 86, smartSubsample: true, effort: 6 }).toFile(small);
    console.log(`phone/${path.basename(small)}`, kb(small));
  }
  // What stands there until it is in: its own colours, left to right.
  const row = await sharp(data, { raw: info }).resize(5, 1, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer();
  console.log(name.padEnd(9), `${info.width}x${info.height}`, kb(from), '->', kb(file), '| until it is in:', Array.from({ length: 5 }, (_, i) => '#' + row.subarray(i * 3, i * 3 + 3).toString('hex')).join(', '));
}));
fs.rmSync(tmp, { recursive: true, force: true });
