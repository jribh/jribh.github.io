// A visit to the home page as someone has it for the first time, measured in a real, visible Chrome with a new, empty profile:
// when the page opens, and which frames are lost on one scroll from top to bottom. Needs nothing installed but Node 22 and Chrome.
//
//   node tools/perf/visit.mjs --dist dist                 serves that folder on localhost and visits it
//   node tools/perf/visit.mjs --url https://jribh.com/    or visits an address
//     --runs 3        visits, each with a new profile
//     --again         each visit is followed by a second one with the same profile
//     --mbit 10       the connection's speed (--rtt 50: its round trip in ms)
//     --trace         lists what kept the browser's graphics process busy during the scroll (slows it a little)
//     --no-warm       skips the page's own warm-up (src/warmPaint.js): with --trace, everything the scroll would have to build
//     --edge          Edge instead of Chrome; --chrome <path>: any other Chromium
//     --size 1440x900 the window's size (else maximised)
//
// Keep the window in front and the mouse still while it runs, and nothing else busy. Serve on localhost or https only: elsewhere the
// page can't tell that it is in Chromium, and does no warm-up. Never compare a headless browser's numbers with these.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RUNS = +opt('runs', 1), SPEED = 1100; // px a second

// ---- the browser
function browserPath() {
  if (opt('chrome')) return opt('chrome');
  const E = process.env, edge = flag('edge');
  const list = process.platform === 'win32'
    ? [E.PROGRAMFILES, E['PROGRAMFILES(X86)'], E.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, edge ? 'Microsoft/Edge/Application/msedge.exe' : 'Google/Chrome/Application/chrome.exe'))
    : process.platform === 'darwin'
      ? [edge ? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : [edge ? '/usr/bin/microsoft-edge' : '/usr/bin/google-chrome'];
  const found = list.find((p) => fs.existsSync(p));
  if (!found) throw new Error(`No browser at ${list.join(' or ')}: give its path with --chrome`);
  return found;
}

/** Starts it and connects to its page. */
async function open(profile) {
  const port = 9300 + Math.floor(Math.random() * 600), size = opt('size');
  const child = spawn(browserPath(), [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check',
    '--disable-search-engine-choice-screen', '--disable-sync', size ? `--window-size=${size.replace('x', ',')}` : '--start-maximized', 'about:blank'], { stdio: 'ignore' });
  let info = null;
  for (let i = 0; i < 80 && !info; i++) { await sleep(150); info = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null); }
  if (!info) throw new Error('The browser did not start');
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const waiting = new Map(), heard = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); if (w) d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } else heard.forEach((f) => f(d));
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const page = (await send('Target.getTargets')).targetInfos.find((t) => t.type === 'page');
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  const S = (method, params) => send(method, params, sessionId);
  const run = async (fn, ...args) => {
    const r = await S('Runtime.evaluate', { expression: `(${fn}).apply(null, ${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const close = async () => { await Promise.race([send('Browser.close').catch(() => {}), sleep(3000)]); await sleep(500); try { child.kill(); } catch {} };
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  return { product: info.Browser, send, S, run, close, heard };
}

// ---- the folder, served
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', mp3: 'audio/mpeg', woff2: 'font/woff2', glb: 'model/gltf-binary', json: 'application/json', pdf: 'application/pdf' };
function serve(dir) {
  const root = path.resolve(dir);
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error(`No index.html in ${root}: npm run build first`);
  return new Promise((ready) => {
    const server = http.createServer((q, s) => {
      let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
      if (!f.startsWith(root)) { s.statusCode = 403; return s.end(); }
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) { s.statusCode = 404; return s.end(); }
      const all = fs.statSync(f).size, range = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
      s.setHeader('content-type', TYPES[path.extname(f).slice(1)] || 'application/octet-stream');
      s.setHeader('cache-control', 'max-age=600'); s.setHeader('accept-ranges', 'bytes');
      const from = range ? +range[1] : 0, to = range && range[2] ? +range[2] : all - 1;
      if (range) { s.statusCode = 206; s.setHeader('content-range', `bytes ${from}-${to}/${all}`); }
      s.setHeader('content-length', to - from + 1);
      fs.createReadStream(f, { start: from, end: to }).pipe(s);
    }).listen(0, '127.0.0.1', () => ready(`http://localhost:${server.address().port}/`));
  });
}

// ---- in the page: when things happen, and its frames
function watch(noWarm) {
  if (noWarm) try {
    const v = navigator.userAgentData.brands.find((b) => b.brand === 'Chromium').version;
    for (const k of ['paint-warmed', 'paint-warmed-2', 'paint-warmed-3', 'paint-warmed-4', 'paint-warmed-5']) localStorage.setItem(k, `${v}@${Date.now()}`);
  } catch {}
  const M = {}, V = window.__visit = { M, frames: [], on: false, long: [] }, set = (k) => { if (!(k in M)) M[k] = Math.round(performance.now()); };
  const t = setInterval(() => {
    const o = document.querySelector('.loading-overlay');
    if (document.querySelector('.warm-samples, html.is-warming')) set('warm-up starts'); else if ('warm-up starts' in M) set('warm-up ends');
    if (o && o.style.opacity !== '' && +o.style.opacity < 0.98) set('opens');
    if (window.__startupDone) { set('intro over'); clearInterval(t); }
  }, 15);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) V.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  const frame = (now) => { if (V.on) V.frames.push([now, Math.round(window.smoothScroll?.scrollCurrent || window.scrollY || 0)]); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}

const TRACE = ['gpu', 'viz', 'gpu.dawn', 'gpu.angle', 'cc', 'blink.user_timing', 'disabled-by-default-skia', 'disabled-by-default-skia.gpu', 'disabled-by-default-skia.shaders', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.device'];
async function traced(b, work) {
  const events = []; let ended;
  const done = new Promise((r) => { ended = r; });
  b.heard.push((d) => { if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); if (d.method === 'Tracing.tracingComplete') ended(); });
  await b.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: TRACE } });
  await work();
  await b.send('Tracing.end');
  await Promise.race([done, sleep(20000)]);
  // The graphics process's long slices, the innermost of each stack, with the place on the page they fell in.
  const gpu = events.filter((e) => e.name === 'process_name' && /GPU/i.test(e.args?.name || '')).map((e) => e.pid);
  const marks = events.filter((e) => /^y\d+$/.test(e.name)).map((e) => [e.ts, e.name]).sort((x, y) => x[0] - y[0]);
  const at = (ts) => { let r = ''; for (const [m, n] of marks) { if (m > ts) break; r = n; } return r; };
  const long = events.filter((e) => e.ph === 'X' && e.dur > 12000 && gpu.includes(e.pid) && at(e.ts)).sort((x, y) => x.ts - y.ts);
  const inner = long.filter((e) => !long.some((o) => o !== e && o.tid === e.tid && o.ts >= e.ts && o.ts + o.dur <= e.ts + e.dur && o.dur > 0.5 * e.dur && o.dur < e.dur));
  console.log(`    held in the graphics process during the scroll: ${inner.length} slices over 12 ms`);
  for (const e of inner.slice(0, 60)) console.log(`    ${at(e.ts).padEnd(7)} ${(e.dur / 1000).toFixed(0).padStart(4)} ms  ${e.name}  ${JSON.stringify(e.args || {}).slice(0, 220)}`);
  const file = path.join(os.tmpdir(), `visit-trace-${Date.now()}.json`);
  // A part at a time: at 240 Hz the whole is longer than a string can be.
  const out = fs.openSync(file, 'w');
  for (let i = 0; i < events.length; i += 5000) fs.writeSync(out, (i ? ',\n' : '{"traceEvents":[\n') + events.slice(i, i + 5000).map((e) => JSON.stringify(e)).join(',\n'));
  fs.writeSync(out, events.length ? '\n]}' : '{"traceEvents":[]}');
  fs.closeSync(out);
  console.log(`    whole trace (for ui.perfetto.dev): ${file}`);
}

async function visit(b, url, name) {
  const refresh = await b.run(() => new Promise((done) => { const t = []; const f = (n) => { t.push(n); if (t.length < 90) requestAnimationFrame(f); else { const d = t.slice(20).map((x, i) => x - t[i + 19]).sort((a, c) => a - c); done(d[d.length >> 1]); } }; requestAnimationFrame(f); }));
  if (opt('mbit')) await b.S('Network.emulateNetworkConditions', { offline: false, latency: +opt('rtt', 50), downloadThroughput: +opt('mbit') * 125000, uploadThroughput: +opt('mbit') * 40000 });
  const { identifier } = await b.S('Page.addScriptToEvaluateOnNewDocument', { source: `(${watch})(${flag('no-warm')})` });
  await b.S('Page.navigate', { url });
  let up = null;
  for (let i = 0; i < 300 && !up; i++) { await sleep(200); up = await b.run(() => (window.__startupDone ? { v: document.visibilityState, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, scene: window.__perfDebug?.status, max: window.smoothScroll?.maxScroll?.() ?? document.scrollingElement.scrollHeight - innerHeight } : null)).catch(() => null); }
  if (!up) { console.log(`${name}: the intro did not finish within a minute`); return; }
  if (up.v !== 'visible') console.log('    NOT VISIBLE: the window has to be in front, these numbers mean nothing');
  await sleep(1200);
  const scroll = async () => {
    await b.run(() => { __visit.on = true; __visit.id = setInterval(() => performance.mark('y' + Math.round(window.smoothScroll?.scrollCurrent || window.scrollY || 0)), 50); });
    const end = up.max + 200, t0 = performance.now();
    for (let sent = 0; sent < end;) {
      const d = Math.min(end, (performance.now() - t0) / 1000 * SPEED) - sent;
      if (d >= 1) { sent += d; b.S('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(up.w * 0.62), y: Math.round(up.h * 0.55), deltaX: 0, deltaY: d }).catch(() => {}); }
      await sleep(8);
    }
    await sleep(600);
    await b.run(() => { __visit.on = false; clearInterval(__visit.id); });
  };
  if (flag('trace')) await traced(b, scroll); else await scroll();
  const r = await b.run(() => ({ M: __visit.M, frames: __visit.frames, long: __visit.long, scene: window.__perfDebug?.status, y: Math.round(window.smoothScroll?.scrollCurrent || window.scrollY || 0) }));
  await b.S('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  const iv = r.frames.slice(1).map((f, i) => [f[0] - r.frames[i][0], r.frames[i][1]]);
  const lost = iv.reduce((s, [ms]) => s + Math.max(0, Math.round(ms / refresh) - 1), 0), slow = iv.filter(([ms]) => ms > Math.max(1.6 * refresh, 24));
  console.log(`${name}: opens after ${r.M.opens} ms (warm-up ${'warm-up ends' in r.M ? r.M['warm-up ends'] - r.M['warm-up starts'] + ' ms, from ' + r.M['warm-up starts'] : 'none'}), intro over ${r.M['intro over']}`);
  console.log(`    scroll: ${iv.length} frames at ${(1000 / refresh).toFixed(0)} Hz, ${lost} lost (${(100 * lost / (iv.length + lost)).toFixed(1)}%), held ${Math.round(slow.reduce((s, [ms]) => s + ms - refresh, 0))} ms in all, worst ${Math.round(Math.max(...iv.map((x) => x[0])))} ms`);
  console.log(`    longest: ${[...slow].sort((x, y) => y[0] - x[0]).slice(0, 8).map(([ms, y]) => `${Math.round(ms)} ms at ${y}`).join(', ') || 'none'}`);
  console.log(`    window ${up.w}x${up.h} at ${up.dpr}x, scene ${r.scene ? `${r.scene.name} ${r.scene.dpr.toFixed(2)}x` : '-'}, scrolled to ${r.y} of ${Math.round(up.max)}, page's own long tasks before opening ${r.long.filter((x) => x[0] < r.M.opens).map((x) => x[1]).join('+') || 0} ms`);
}

if (typeof WebSocket === 'undefined') throw new Error('Needs Node 22 or newer');
const url = opt('url') || await serve(opt('dist', 'dist'));
for (let i = 1; i <= RUNS; i++) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'visit-'));
  let b = null;
  const stuck = setTimeout(() => { console.log('Stopped after two minutes. (Seen now and then on a Mac: the connection to the browser stuck while the page ran on. Run it again.)'); process.exit(3); }, 120000);
  try {
    b = await open(profile);
    if (i === 1) console.log(`${b.product}, ${url}`);
    await visit(b, url, `first visit ${i}`);
    if (flag('again')) { await b.S('Page.navigate', { url: 'about:blank' }); await sleep(800); await visit(b, url, `  second visit ${i}`); }
  } finally {
    clearTimeout(stuck);
    if (b) await b.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch {}
  }
}
process.exit(0);
