// Shoots the phones' footage of the head from the real scene: src/assets/phone/head.mp4 (HEVC, for iPhones), head-h264.mp4
// (everything else), head-first.webp (its first frame, shown until it plays), head-lids.webp (a blink, laid over its first
// frames when the page wants one), head-wide.webp (one frame, wider, for a phone on its side), head-unlit.webp and
// head-unlit-wide.webp (the head in the intro's dark, twice as bright, to keep its few steps), head-rise*.mp4 (the intro:
// the head comes up from looking down as its eyes open, and ends in the loop) with head-unlit-down.webp and
// head-unlit-down-wide.webp (the dark before it), rooms.webp (the empty room in
// each light) and head.json (what the page needs to know about them: phone/scene.js).
//
//   1. a dev server of the site:  npm run start:fast
//   2. node tools/phone/film.mjs [http://localhost:1234] [--only loop,turn,lids,wide,unlit,rise,rooms,stills] [--kit tablet] [--out dir] [--size 768]
//
// --kit tablet: the tablets' (src/assets/tablet): one wide frame for both ways they are held, in the computer's room, which is framed
// for each (rooms.webp upright, rooms-wide.webp on its side); no wide stills.
//
// --fine, with --kit tablet: the finer footage tablets show while the page rests (head-fine-dark, -red and -light.mp4, one light each over
// its depth and the hair's clearness, head-lids-fine.webp: HEVC only, half as fine again; tablet/kit.js). Shoot it whenever the usual
// one is, about ten minutes: ... --kit tablet --fine
//
// turn, with --kit tablet: iPads' film for Contact on their side, where the head turns toward the form (head-turn.mp4: headFilm.js turn(), phone/shaders.js
// TURNING), and with --fine the turned head at rest there (head-fine-turned.mp4) and its blink (head-lids-turned.webp). HEVC only. Part of the usual runs;
// alone: --kit tablet --only turn, and again with --fine (about four minutes each).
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
const tablet = opt('kit') === 'tablet';
const out = opt('out') || path.join(root, tablet ? 'src/assets/tablet' : 'src/assets/phone');
const fine = tablet && args.includes('--fine'); // (the usual pictures and head.json go with it)
const only = opt('only')?.split(',') || (fine ? ['loop', 'turn', 'lids'] : undefined);
const wants = (name) => !only || only.includes(name);
const ffmpeg = process.env.FFMPEG || 'ffmpeg';

// ---- the loop: as long as the hair's Wind clip, so it has no seam. The head always faces us.
const SECONDS = 9, FPS = 30;
const FRAME = [0, 1, tablet ? 36 : 26]; // its middle, its foot and its width, in the scene's units
const W = +(opt('size') || (fine ? 1728 : tablet ? 1152 : 768)), H = Math.round(W * 32 / FRAME[2] / 8) * 8; // one light's picture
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
const EYES = 0.23 * 26 / FRAME[2];
const LIDS = [0.5 - EYES, 0.335, 0.5 + EYES, 0.465].map((v) => +v.toFixed(4)); // where the eyes are in the frame: left, top, right, bottom
// Contact beside the form: how far he turns (degrees: main.js updateSection6Effects), and the depths its reliefs span.
const TURN = { by: 18, reach: [172, 212] };
// The intro's rise, as desktop has it (main.js startStartupSequence, initialChinLiftRad): from the lights on, the eyes open and
// the head comes up from looking down. It runs on in the loop, from this second of it, which is well clear of the look aside.
const RISE = { from: 4.5, lead: 0.25, wait: 0.175, takes: 1.2, tail: 0.3, down: 0.25 * 180 / Math.PI, shut: 0.8, opens: 0.35, fps: 60 };
RISE.lasts = RISE.wait + RISE.takes; // (lead: still frames first, for the page to have it ready; tail: the loop's own, until that plays)
const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);
const rising = (pose, t) => ({ ...pose, up: pose.up - RISE.down * (1 - inOut(clamp01((t - RISE.wait) / RISE.takes))), blink: RISE.shut * (1 - smooth(0, RISE.opens, t)) });
const RISES = {
  'head-rise': { frame: FRAME, tail: RISE.tail, pose: (t) => rising(LOOP(RISE.from + Math.max(0, t)), t) },
  // (On its side there is no loop: the hair comes to rest as the still picture has it, WIDE_POSE.)
  'head-rise-wide': { frame: [0, 1, 36], tail: 0, pose: (t) => rising({ ...WIDE_POSE, wind: (SECONDS - (RISE.lasts - clamp01(t / RISE.lasts) * RISE.lasts) ** 2 / (2 * RISE.lasts)) % SECONDS }, t) },
};
if (tablet) delete RISES['head-rise-wide'];
const WIDE_POSE = { ...LOOP(6.2), wind: 0 };
const WIDE = [0, 1, 36];                               // the wide frame: its middle, its foot, its width

// ---- the still head in place of the desktop's scene, and of the loop on a phone on its side (src/stillScene.js has the same frame)
const STILL = { w: 1440, h: 1240, ss: 2, quality: 0.8, frame: [0, 1, 36] };
const STILLS = { dark: { wind: 0 }, red: { wind: 3.4, ...LIGHTS.red }, light: { wind: 4.4, ...LIGHTS.light } };

// (The room, and what the page adds to the look for its width, are a phone's.)
const browser = await chromium.launch({ args: ['--use-angle=' + ({ win32: 'd3d11', darwin: 'metal' }[process.platform] || 'swiftshader'), '--enable-gpu', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHROMIUM });
const p = await (await browser.newContext({ viewport: tablet ? { width: 1366, height: 940 } : { width: 390, height: 844 } })).newPage();
p.on('pageerror', (e) => console.error('page:', e.message));
await p.goto(site + `/?film${tablet ? '=tablet' : ''}&scene=live`);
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
  const colour = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-an'];
  /** The sheet's lights apart: each over the depth and the clearness, half size (shaders.js SOLO). (The red room's has the most in it.) */
  const solos = async (raw, crf) => {
    const files = [];
    for (const [light, x, y] of [['dark', 0, 0], ['red', W, 0], ['light', 0, H]]) {
      const file = path.join(tmp, `head-fine-${light}.mp4`), [vf, ...rest] = colour.slice(1);
      await run(['-i', raw, '-filter_complex', `[0]split=3[a][b][c];[a]crop=${W}:${H}:${x}:${y}[p];[b]crop=${W}:${H}:${W}:${H},scale=${W / 2}:${H / 2}:flags=area[d];[c]crop=${W / 2}:${H / 2}:0:${2 * H}[e];[d][e]hstack[q];[p][q]vstack,${vf}`,
        ...rest, '-c:v', 'libx265', '-preset', 'slow', '-crf', String(+crf + (light === 'red' ? 0.5 : 0)), '-tag:v', 'hvc1', '-x265-params', 'log-level=error:keyint=45:bframes=4', file]);
      files.push(file);
    }
    return files;
  };
  const films = async (raw, name, crf, crf264, key) => {
    const files = [path.join(tmp, name + '.mp4'), path.join(tmp, name + '-h264.mp4')];
    await run(['-i', raw, ...colour, '-c:v', 'libx265', '-preset', 'slow', '-crf', crf, '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=${key}:bframes=4`, files[0]]);
    await run(['-i', raw, ...colour, '-c:v', 'libx264', '-preset', 'slow', '-crf', crf264, '-profile:v', 'high', '-g', String(key), files[1]]);
    return files;
  };
  const keep = (f) => { made.push([path.join(out, path.basename(f)), fs.readFileSync(f)]); console.log(`${path.basename(f)}: ${kb(f)}`); };
  const json = path.join(out, 'head.json'), about = fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : {};
  const meta = (more) => { if (fine) return; Object.assign(about, more); made.push([json, Buffer.from(JSON.stringify(about) + '\n')]); };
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
    const files = fine ? await solos(raw, opt('crf') || '26') : await films(raw, 'head', opt('crf') || '27', opt('crf264') || '26', 90);
    if (!fine) await webp('head-first', fs.readFileSync(path.join(tmp, 'first.png')), 72);
    for (const f of files) keep(f);
    meta({ w: W, h: H, fps: FPS, seconds: SECONDS, bytes: fs.statSync(files[0]).size, frame: FRAME, near: NEAR, ...(tablet ? {} : { wide: WIDE }), eyes: eyes.map((e) => e.map((v) => +v.toFixed(4))), lids: LIDS, blink: BLINK.length });
  }
  if (wants('turn') && tablet) {
    const count = SECONDS * FPS, raw = path.join(tmp, 'turn.mkv'), turned = (s) => ({ ...s, orbit: -TURN.by });
    const eyes = await p.evaluate(([s, o]) => window.__headFilm.eyes(s, o), [turned(LOOP(0)), shot]), middle = (eyes[0][0] + eyes[1][0]) / 2;
    const box = [middle - EYES, LIDS[1], middle + EYES, LIDS[3]].map((v) => +v.toFixed(4)), light = { light: LIGHTS.light };
    await run(['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', raw], async (pipe) => {
      for (let i = 0; i < count; i++) {
        const s = LOOP(i / FPS);
        const png = bytes(await p.evaluate(([f, s, o]) => window.__headFilm[f](s, o), fine ? ['sheet', turned(s), { ...shot, lights: light }] : ['turn', s, { ...shot, ...TURN }]));
        if (!pipe.write(png)) await new Promise((r) => pipe.once('drain', r));
        if (i % 60 === 59) console.log(`  turn: ${i + 1} of ${count}`);
      }
      pipe.end();
    });
    const file = path.join(tmp, fine ? 'head-fine-turned.mp4' : 'head-turn.mp4'), [vf, ...rest] = colour.slice(1);
    const lay = fine ? `[0]split=2[a][b];[a]crop=${W}:${H}:0:${H}[p];[b]crop=${W}:${H}:${W}:${H},scale=${W / 2}:${H / 2}:flags=area,pad=${W}:${H / 2}:0:0[q];[p][q]vstack,${vf}` : vf;
    await run(['-i', raw, '-filter_complex', lay, ...rest, '-c:v', 'libx265', '-preset', 'slow', '-crf', opt('crf') || (fine ? '26' : '27'), '-tag:v', 'hvc1', '-x265-params', `log-level=error:keyint=${fine ? 45 : 90}:bframes=4`, file]);
    keep(file);
    if (fine) await webp('head-lids-turned', bytes(await p.evaluate(([f, o]) => window.__headFilm.lids(f, o), [BLINK.map((blink, i) => turned({ ...LOOP(i / FPS), blink })), { ...shot, lights: light, box }])), 80);
    meta({ turn: { by: TURN.by, lids: box } });
  }
  if (wants('lids')) await webp(fine ? 'head-lids-fine' : 'head-lids', bytes(await p.evaluate(([f, o]) => window.__headFilm.lids(f, o), [BLINK.map((blink, i) => ({ ...LOOP(i / FPS), blink })), { ...shot, box: LIDS }])), 80);
  if (wants('wide') && !tablet) await webp('head-wide', bytes(await p.evaluate(([s, o]) => window.__headFilm.sheet(s, o), [WIDE_POSE, { ...shot, frame: WIDE }])), 72);
  if (wants('unlit')) {
    // (Level: for a page that may not play the rise.)
    for (const [name, s, frame] of tablet ? [['head-unlit', LOOP(0), FRAME], ['head-unlit-down', RISES['head-rise'].pose(0), FRAME]] : [['head-unlit', LOOP(0), FRAME], ['head-unlit-wide', WIDE_POSE, WIDE], ['head-unlit-down', RISES['head-rise'].pose(0), FRAME], ['head-unlit-down-wide', RISES['head-rise-wide'].pose(0), WIDE]]) {
      const png = bytes(await p.evaluate(([s, o]) => window.__headFilm.unlit(s, o), [s, { ...shot, frame }]));
      await webp(name, png, 84, ['-vf', 'format=gbrp,lutrgb=r=val*2:g=val*2:b=val*2']);
    }
  }
  if (wants('rise')) {
    const { dark, red } = LIGHTS;
    let size = 0; // (the upright one's: how quick the line is goes by it, scene.js)
    for (const [name, { frame, tail, pose }] of Object.entries(RISES)) {
      const raw = path.join(tmp, name + '.mkv'), lead = Math.round(RISE.lead * RISE.fps), count = Math.round((RISE.lead + RISE.lasts + tail) * RISE.fps) + 1;
      let png = null;
      await run(['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(RISE.fps), '-i', '-', '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', raw], async (pipe) => {
        for (let i = 0; i < count; i++) {
          if (!png || i > lead) png = bytes(await p.evaluate(([s, o]) => window.__headFilm.sheet(s, o), [pose((i - lead) / RISE.fps), { ...shot, frame, lights: { dark, red } }]));
          if (!pipe.write(png)) await new Promise((r) => pipe.once('drain', r));
          if (i % 30 === 29) console.log(`  ${name}: ${i + 1} of ${count}`);
        }
        pipe.end();
      });
      const files = await films(raw, name, tablet ? '28' : '29', '27', 240);
      files.forEach(keep);
      size ||= fs.statSync(files[0]).size;
    }
    meta({ rise: { from: RISE.from, lead: RISE.lead, lasts: RISE.lasts, bytes: size } });
  }
  if (wants('rooms')) {
    // Side by side: dark (three times as bright, to keep its few steps), red, light.
    for (const [file, size, view] of tablet ? [['rooms', { w: 72, h: 90 }, { width: 1024, height: 1280 }], ['rooms-wide', { w: 120, h: 82 }, { width: 1366, height: 940 }]] : [['rooms', { w: 48, h: 120 }]]) {
      if (view) { await p.setViewportSize(view); await p.waitForTimeout(600); }
      const list = [];
      for (const name of ['dark', 'red', 'light']) { const f = path.join(tmp, name + '.png'); fs.writeFileSync(f, bytes(await p.evaluate(([s, o]) => window.__headFilm.room(s, o), [LIGHTS[name], size]))); list.push(f); }
      const webp = path.join(tmp, file + '.webp');
      await run([...list.flatMap((f) => ['-i', f]), '-filter_complex', '[0]format=gbrp,lutrgb=r=val*3:g=val*3:b=val*3[a];[1]format=gbrp[b];[2]format=gbrp[c];[a][b][c]hstack=3,format=bgra', '-c:v', 'libwebp', '-lossless', '1', webp]);
      made.push([path.join(out, file + '.webp'), fs.readFileSync(webp)]);
      console.log(`${file}: ${kb(webp)}`);
    }
  }
  if (wants('stills') && !tablet) {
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
