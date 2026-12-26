// The smallest file that looks the same, for new pictures: AVIF (4:4:4, so small coloured type stays sharp) or WebP.
//
//   npm i --no-save sharp bytecut-ssimulacra2
//   node tools/pictures.mjs src/assets/new.png [--format webp] [--score 90] [--out src/assets]
//   node tools/pictures.mjs tools/drawings/new.svg --score 93      (a drawing: at twice its size)
//
// "The same": SSIMULACRA2 of 90 or more (93 for drawings with small type), and no 8x8 block's colour off by more than 4 of 255. On a
// project page a picture is <picture><source type="image/avif" srcset="x.avif" /><img src="x.webp" ...></picture>, the WebP (near
// lossless: made beside it) for browsers without AVIF. The heavy drawings are pictures because as SVGs each took 10 to 35 ms to paint
// on a fast computer, as it scrolled in; tools/drawings/ has their sources. If a picture has grain, take that out first and
// lay it on in the page: tools/banners/.
import fs from 'node:fs';
import path from 'node:path';
import { loadScorer } from 'bytecut-ssimulacra2';
import sharp from 'sharp';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; };
const format = opt('format', 'avif'), out = opt('out', 'src/assets'), least = +opt('score', 90);
const scorer = await loadScorer(), GROUND = '#0c0c0c'; // (the project pages')
for (const file of args) {
  const drawing = file.endsWith('.svg'), name = path.basename(file).replace(/\.\w+$/, '');
  const picture = drawing ? await sharp(file, { density: 144 }).png().toBuffer() : fs.readFileSync(file);
  const flat = (x) => sharp(x).flatten({ background: GROUND }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { data: ref, info: { width, height } } = await flat(picture);
  const encode = (quality) => (format === 'avif' ? sharp(picture).avif({ quality, chromaSubsampling: '4:4:4', effort: 5 }) : sharp(picture).webp({ quality, smartSubsample: true, effort: 6 })).toBuffer();
  const same = async (b) => {
    const { data } = await flat(b);
    if (scorer.score({ data: ref, width, height }, { data, width, height }) < least) return false;
    for (let y = 0; y + 8 <= height; y += 8) for (let x = 0; x + 8 <= width; x += 8) for (let k = 0; k < 3; k++) {
      let s = 0;
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = ((y + j) * width + x + i) * 3 + k; s += data[p] - ref[p]; }
      if (Math.abs(s / 64) > 4) return false;
    }
    return true;
  };
  let lo = 45, hi = 96, best = null;
  while (lo <= hi) { const q = (lo + hi) >> 1, b = await encode(q); if (await same(b)) { best = { q, b }; hi = q - 1; } else lo = q + 1; }
  if (!best) { console.log(`${name}: ${format} doesn't get there`); continue; }
  fs.writeFileSync(path.join(out, `${name}.${format}`), best.b);
  if (format === 'avif' && !fs.existsSync(path.join(out, name + '.webp'))) await sharp(picture).webp({ nearLossless: true, quality: 60, effort: 6 }).toFile(path.join(out, name + '.webp'));
  console.log(`${name}: ${width}x${height}, ${(fs.statSync(file).size / 1000).toFixed(0)} -> ${(best.b.length / 1000).toFixed(0)} kB (quality ${best.q})`);
}
