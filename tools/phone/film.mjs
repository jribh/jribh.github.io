// Shoots the phones' footage of the head from the real scene: src/assets/phone/head.mp4 (HEVC, for iPhones), head-h264.mp4
// (everything else), head-first.webp (its first frame, shown until it plays), head-lids.webp (a blink, laid over its first
// frames when the page wants one), head-wide.webp (one frame, wider, for a phone on its side), head-unlit.webp and
// head-unlit-wide.webp (the head in the intro's dark, twice as bright, to keep its few steps), rooms.webp (the empty room in
// each light) and head.json (what the page needs to know about them: phone/scene.js).
//
//   1. a dev server of the site:  npm run start:fast
//   2. node tools/phone/film.mjs [http://localhost:1234] [--only loop,lids,wide,unlit,rooms,stills] [--out dir] [--size 768]
//
// It drives window.__headFilm (src/headFilm.js, loaded at ?film). Shoot again after any change to the head, its light, its
// metal or the rooms; change a move of the head in LOOP here. Needs a real GPU, and ffmpeg with libx265 (on the PATH, or
// its path in FFMPEG). About two minutes. (The single pictures also come out right without a GPU, slowly: that is what it
// draws with on Linux. CHROMIUM: the path of a browser to use.)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(root, 'case-studies/nexus/package.json'))('playwright');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; };
const site = args[0] && !args[0].startsWith('--') ? args[0] : 'http://localhost:1234';
const out = opt('out') || path.join(root, 'src/assets/phone');
const only = opt('only')?.split(',');
const wants = (name) => !only || only.includes(name);
const ffmpeg = process.env.FFMPEG || 'ffmpeg';

// ---- the loop: as long as the hair's Wind clip, so it has no seam. The head always faces us.
const SECONDS = 9, FPS = 30;
const W = +(opt('size') || 768), H = Math.round(W * 32 / 26 / 8) * 8; // one light's picture
const FRAME = [0, 1, 26];      // its middle, its foot and its width, in the scene's units
const NEAR = [150, 240];       // the depths from the camera that its depth picture spans, white to black
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const FROM = 4.5; // the loop starts here in the clip: at the look aside, which a blink goes with (head-lids.webp)
const LOOP = (from) => {
  const t = (from + FROM) % SECONDS;
  const p = t / SECONDS * TAU;
  // Two breaths, the second a little shallower; the weight shifts by half a degree; one look aside, the eyes first.
  const breath = (0.5 - 0.5 * Math.cos(2 * p)) * (0.92 + 0.08 * Math.cos(p));
  const away = smooth(4.7, 5.6, t) * (1 - smooth(6.9, 8.2, t)), eyes = smooth(4.55, 4.75, t) * (1 - smooth(6.7, 6.95, t));
  return {
    wind: t, breath,
    right: 0.5 * Math.sin(p + 0.6) - 4.2 * away,
    up: 0.35 * Math.sin(p + 2.1) + 0.9 * away,
    gaze: [-0.35 * (eyes - 0.75 * away), 0.12 * (eyes - 0.75 * away)],
  };
};
// (mood: the face's rest in the section that light belongs to, main.js SECTION_MOODS)
const LIGHTS = {
  dark: {},
  red: { mood: 'intrigued', time: 2.5, irid: 9, sunY: 0.6, lag: 1, shift: 0, lamp: [0.06, 0.8] },
  light: { mood: 'warm', dawn: 1.55 },
};
const BLINK = [0.35, 0.85, 1, 0.9, 0.62, 0.34, 0.12]; // how far shut, over the loop's first frames
const LIDS = [0.27, 0.335, 0.73, 0.465];               // where the eyes are in the frame: left, top, right, bottom
const WIDE = [0, 1, 36];                               // the wide frame: its middle, its foot, its width

// ---- the still head in place of the desktop's scene, and of the loop on a phone on its side (src/stillScene.js has the same frame)
const STILL = { w: 1440, h: 1240, ss: 2, quality: 0.8, frame: [0, 1, 36] };
const STILLS = { dark: { wind: 0 }, red: { wind: 3.4, ...LIGHTS.red }, light: { wind: 4.4, ...LIGHTS.light } };

// (The room, and what the page adds to the look for its width, are a phone's.)
const browser = await chromium.launch({ args: ['--use-angle=' + ({ win32: 'd3d11', darwin: 'metal' }[process.platform] || 'swiftshader'), '--enable-gpu', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHROMIUM });
const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
p.on('pageerror', (e) => console.error('page:', e.message));
await p.goto(site + '/?film&scene=live');
await p.waitForFunction(() => window.__headFilm, null, { timeout: 180000 });
fs.mkdirSync(out, { recursive: true });
const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');
const kb = (f) => `${(fs.statSync(f).size / 1024).toFixed(0)} KB`;
const made = []; // [file, its bytes], written once everything is shot: the dev server reloads the page when a file of the site changes
const run = (a, input) => new Promise((ok, no) => {
  const c = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  c.on('error', no); c.on('close', (code) => (code ? no(new Error('ffmpeg ' + code)) : ok()));
  if (input) input(c.stdin);
});
const tmp = fs.mkdtempSync(path.join(out, '.film-'));
try {
  const shot = { w: W, h: H, ss: 2, frame: FRAME, near: NEAR, lights: LIGHTS };
  const webp = async (name, png, quality, filter = []) => {
    const from = path.join(tmp, name + '.png'), file = path.join(tmp, name + '.webp');
    fs.writeFileSync(from, png);
    await run(['-i', from, ...filter, '-c:v', 'libwebp', '-quality', String(quality), file]);
    made.push([path.join(out, name + '.webp'), fs.readFileSync(file)]);
    console.log(`${name}.webp: ${kb(file)}`);
  };
  if (wants('loop')) {
    const count = SECONDS * FPS, raw = path.join(tmp, 'loop.mkv');
    const eyes = await p.evaluate(([s, o]) => window.__headFilm.eyes(s, o), [LOOP(0), shot]);
    await run(['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', raw], async (pipe) => {
      for (let i = 0; i < count; i++) {
        const png = bytes(await p.evaluate(([s, o]) => window.__headFilm.sheet(s, o), [LOOP(i / FPS), shot]));
        if (i === 0) fs.writeFileSync(path.join(tmp, 'first.png'), png);
        if (!pipe.write(png)) await new Promise((r) => pipe.once('drain', r));
        if (i % 60 === 59) console.log(`  ${i + 1} of ${count}`);
      }
      pipe.end();
    });
    const colour = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-an'];
    const files = [path.join(tmp, 'head.mp4'), path.join(tmp, 'head-h264.mp4')];
    await run(['-i', raw, ...colour, '-c:v', 'libx265', '-preset', 'slow', '-crf', opt('crf') || '27', '-tag:v', 'hvc1', '-x265-params', 'log-level=error:keyint=90:bframes=4', files[0]]);
    await run(['-i', raw, ...colour, '-c:v', 'libx264', '-preset', 'slow', '-crf', opt('crf264') || '26', '-profile:v', 'high', '-g', '90', files[1]]);
    await webp('head-first', fs.readFileSync(path.join(tmp, 'first.png')), 72);
    for (const f of files) { made.push([path.join(out, path.basename(f)), fs.readFileSync(f)]); console.log(`${path.basename(f)}: ${kb(f)}`); }
    made.push([path.join(out, 'head.json'), Buffer.from(JSON.stringify({ w: W, h: H, fps: FPS, seconds: SECONDS, frame: FRAME, near: NEAR, wide: WIDE, eyes: eyes.map((e) => e.map((v) => +v.toFixed(4))), lids: LIDS, blink: BLINK.length }) + '\n')]);
  }
  if (wants('lids')) await webp('head-lids', bytes(await p.evaluate(([f, o]) => window.__headFilm.lids(f, o), [BLINK.map((blink, i) => ({ ...LOOP(i / FPS), blink })), { ...shot, box: LIDS }])), 80);
  if (wants('wide')) await webp('head-wide', bytes(await p.evaluate(([s, o]) => window.__headFilm.sheet(s, o), [{ ...LOOP(6.2), wind: 0 }, { ...shot, frame: WIDE }])), 72);
  if (wants('unlit')) {
    for (const [name, s, frame] of [['head-unlit', LOOP(0), FRAME], ['head-unlit-wide', { ...LOOP(6.2), wind: 0 }, WIDE]]) {
      const png = bytes(await p.evaluate(([s, o]) => window.__headFilm.unlit(s, o), [s, { ...shot, frame }]));
      await webp(name, png, 84, ['-vf', 'format=gbrp,lutrgb=r=val*2:g=val*2:b=val*2']);
    }
  }
  if (wants('rooms')) {
    // Side by side: dark (three times as bright, to keep its few steps), red, light.
    const size = { w: 48, h: 120 };
    const list = [];
    for (const name of ['dark', 'red', 'light']) { const f = path.join(tmp, name + '.png'); fs.writeFileSync(f, bytes(await p.evaluate(([s, o]) => window.__headFilm.room(s, o), [LIGHTS[name], size]))); list.push(f); }
    const file = path.join(tmp, 'rooms.webp');
    await run([...list.flatMap((f) => ['-i', f]), '-filter_complex', '[0]format=gbrp,lutrgb=r=val*3:g=val*3:b=val*3[a];[1]format=gbrp[b];[2]format=gbrp[c];[a][b][c]hstack=3,format=bgra', '-c:v', 'libwebp', '-lossless', '1', file]);
    made.push([path.join(out, 'rooms.webp'), fs.readFileSync(file)]);
    console.log(`rooms: ${kb(file)}`);
  }
  if (wants('stills')) {
    const dir = opt('out') ? path.join(out, 'still') : path.join(root, 'src/assets/still');
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, spec] of Object.entries(STILLS)) {
      const file = bytes(await p.evaluate(([s, o]) => window.__headFilm.shoot(s, o), [spec, STILL]));
      made.push([path.join(dir, name + '.webp'), file]);
      console.log(`still ${name}: ${(file.length / 1024).toFixed(0)} KB`);
    }
  }
  for (const [file, b] of made) fs.writeFileSync(file, b);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  await browser.close();
}
