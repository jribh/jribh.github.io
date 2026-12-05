// Performance triage: switches that turn the 3D scene's heavier parts off one at a time, and live frame timings,
// to find what makes scrolling chop. Off by default and invisible to visitors: open the home page with ?perf in
// the URL (index.htm?perf, or /?perf) to show the panel; ?perf=off hides it again. The switches are kept in
// localStorage while the panel is in use, so a reload keeps them; "Reset" puts everything back.
//
// main.js owns the scene and reads `flags` every frame (and calls `onChange` hooks when a switch moves). This
// module only keeps the state, draws the panel and measures frames.

const KEY = 'perfTriage.v1';

/** Every switch, its default (the site as shipped) and what it turns off. */
export const SWITCHES = [
  { id: 'render', label: '3D scene rendering', hint: 'Off: the scene freezes on its last frame (isolates page/DOM cost)', def: true },
  { id: 'depth', label: 'Depth pre-pass every frame', hint: 'Off: rendered once, then reused (a full extra render of the head)', def: true },
  { id: 'grade', label: 'Bloom + colour grade + SMAA', hint: 'The pass straight after the scene (older than the glass)', def: true },
  { id: 'pyramid', label: 'Blur pyramid + bottom blur', hint: '4 Kawase blurs every frame; off also turns frost off', def: true },
  { id: 'glass', label: 'Fluted glass', hint: 'The reeded glass pass (full screen)', def: true },
  { id: 'frost', label: 'Glass frost', hint: 'Glass stays, but without the frosted blur', def: true },
  { id: 's2text', label: 'Section 2 words in the scene', hint: 'EYE CANDY / BEYOND PRETTY / tagline. Off: the page draws them', def: true },
  { id: 's2redraw', label: 'Section 2 words: redraw while scrolling', hint: 'Off: canvases are not redrawn or re-uploaded to the GPU', def: true },
  { id: 'craft', label: '"What I craft" words in the scene', hint: 'Off: the page draws them', def: true },
  { id: 'lasers', label: 'Eye lasers', hint: '', def: true },
  { id: 'autoq', label: 'Auto quality (adapts resolution)', hint: 'Off: resolution stays where it is, so tests compare fairly', def: true },
];
export const RES_SCALES = [1, 0.75, 0.5, 0.35];

function readQuery() {
  try {
    const q = new URLSearchParams(location.search);
    if (!q.has('perf')) return null;
    return q.get('perf') === 'off' ? 'off' : 'on';
  } catch { return null; }
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}

export function createPerfTriage() {
  const q = readQuery();
  if (q === 'off') { try { localStorage.removeItem(KEY); } catch {} }
  const saved = q === 'off' ? null : load();
  const active = q === 'on' || !!(saved && saved.active);

  const flags = {};
  for (const s of SWITCHES) flags[s.id] = s.def;
  flags.res = 1;
  if (active && saved && saved.flags) {
    for (const s of SWITCHES) if (typeof saved.flags[s.id] === 'boolean') flags[s.id] = saved.flags[s.id];
    if (RES_SCALES.includes(saved.flags.res)) flags.res = saved.flags.res;
  }

  const hooks = new Set();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ active: true, flags })); } catch {} };
  const set = (id, value) => {
    if (flags[id] === value) return;
    flags[id] = value;
    if (active) save();
    for (const h of hooks) { try { h(id, value); } catch (e) { console.warn('[perfTriage]', e); } }
    renderPanel();
  };

  // ---------------- Frame measurements ----------------
  // Frame intervals from rAF timestamps (what the eye sees), the time animate() spends on the main thread
  // (JS + WebGL command submission; the GPU's own work is not visible here), and a few counters.
  const N = 240;
  const intervals = new Float32Array(N); let iHead = 0, iCount = 0;
  const cpu = new Float32Array(N); let cHead = 0, cCount = 0;
  let lastTs = 0;
  const counters = { s2redraw: 0 };
  const perSecond = { s2redraw: 0 };
  let counterWindowStart = performance.now();
  let extra = () => ({});

  // An rAF loop of its own, so it keeps measuring when the scene is switched off.
  const tick = (ts) => {
    if (lastTs) {
      const d = ts - lastTs;
      if (d < 1000) { intervals[iHead] = d; iHead = (iHead + 1) % N; iCount = Math.min(N, iCount + 1); }
    }
    lastTs = ts;
    if (ts - counterWindowStart >= 1000) {
      const k = 1000 / (ts - counterWindowStart);
      for (const key of Object.keys(counters)) { perSecond[key] = Math.round(counters[key] * k); counters[key] = 0; }
      counterWindowStart = ts;
    }
    requestAnimationFrame(tick);
  };
  if (active) requestAnimationFrame(tick);

  function stats() {
    const n = Math.min(iCount, 120); // ~last 2 s at 60 Hz
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(intervals[(iHead - 1 - i + N) % N]);
    const c = [];
    for (let i = 0; i < Math.min(cCount, 120); i++) c.push(cpu[(cHead - 1 - i + N) % N]);
    const sorted = arr.slice().sort((a, b) => a - b);
    const avg = arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    const worst = sorted.length ? sorted[sorted.length - 1] : 0;
    // A hitch: a frame that took clearly longer than the display's normal frame.
    const jank = arr.filter((d) => d > Math.max(median * 1.7, 20)).length;
    const cpuAvg = c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0;
    const cpuWorst = c.length ? Math.max(...c) : 0;
    return { fps: avg ? 1000 / avg : 0, avg, median, p95, worst, jank, cpuAvg, cpuWorst, ...perSecond, ...extra() };
  }

  // ---------------- Panel ----------------
  let root = null, statsEl = null, listEl = null, collapsed = false;
  const css = `
    .perf-triage { position: fixed; top: 8px; right: 8px; z-index: 2147483000; width: 290px; max-height: calc(100vh - 16px);
      overflow: auto; overscroll-behavior: contain; background: rgba(12,12,14,0.9); color: #eee; border: 1px solid #444;
      border-radius: 8px; font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace; padding: 8px; box-sizing: border-box;
      -webkit-backdrop-filter: none; backdrop-filter: none; touch-action: pan-y; }
    .perf-triage, .perf-triage * { cursor: auto !important; user-select: none; -webkit-user-select: none; }
    .perf-triage__head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px; }
    .perf-triage__title { font-weight: 700; }
    .perf-triage button { font: inherit; color: #eee; background: #2a2a2e; border: 1px solid #555; border-radius: 4px; padding: 3px 7px; cursor: pointer !important; }
    .perf-triage__stats { white-space: pre; background: #000; padding: 6px; border-radius: 4px; margin-bottom: 6px; }
    .perf-triage__row { display: flex; gap: 6px; align-items: flex-start; padding: 3px 0; border-top: 1px solid #2a2a2a; }
    .perf-triage__row input { margin: 1px 0 0; width: 14px; height: 14px; flex: none; }
    .perf-triage__row label { flex: 1; }
    .perf-triage__hint { display: block; color: #999; font-size: 10px; }
    .perf-triage__res { display: flex; gap: 4px; flex-wrap: wrap; margin: 4px 0; }
    .perf-triage__res button[aria-pressed="true"] { background: #c33; border-color: #e55; }
    .perf-triage__off { color: #f77; }
    .perf-triage__actions { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px; }
    .perf-triage--collapsed .perf-triage__body { display: none; }
    .perf-triage--collapsed { width: auto; }
  `;

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.className = 'perf-triage';
    root.setAttribute('data-lenis-prevent', '');
    // Keep the panel's clicks and wheel to itself (eye lasers fire on pointerdown; the page scroll takes wheels).
    for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'click']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    root.innerHTML = `
      <div class="perf-triage__head">
        <span class="perf-triage__title">Perf triage</span>
        <span><button type="button" data-act="collapse">–</button></span>
      </div>
      <div class="perf-triage__body">
        <div class="perf-triage__stats">…</div>
        <div>Render resolution</div>
        <div class="perf-triage__res"></div>
        <div class="perf-triage__list"></div>
        <div class="perf-triage__actions">
          <button type="button" data-act="copy">Copy report</button>
          <button type="button" data-act="reset">Reset</button>
          <button type="button" data-act="close">Close</button>
        </div>
      </div>`;
    statsEl = root.querySelector('.perf-triage__stats');
    listEl = root.querySelector('.perf-triage__list');
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'collapse') { collapsed = !collapsed; root.classList.toggle('perf-triage--collapsed', collapsed); b.textContent = collapsed ? '+' : '–'; }
      else if (act === 'reset') { for (const s of SWITCHES) set(s.id, s.def); set('res', 1); }
      else if (act === 'close') { try { localStorage.removeItem(KEY); } catch {} location.search = ''; }
      else if (act === 'copy') copyReport(b);
      else if (b.dataset.res) set('res', parseFloat(b.dataset.res));
    });
    root.addEventListener('change', (e) => {
      const input = e.target;
      if (input && input.dataset.id) set(input.dataset.id, input.checked);
    });
    document.body.appendChild(root);
    renderPanel();
    setInterval(renderStats, 250);
  }

  function renderPanel() {
    if (!root) return;
    root.querySelector('.perf-triage__res').innerHTML = RES_SCALES.map((r) =>
      `<button type="button" data-res="${r}" aria-pressed="${flags.res === r}">${Math.round(r * 100)}%</button>`).join('');
    listEl.innerHTML = SWITCHES.map((s) => `
      <div class="perf-triage__row">
        <input type="checkbox" id="pt-${s.id}" data-id="${s.id}" ${flags[s.id] ? 'checked' : ''}>
        <label for="pt-${s.id}" class="${flags[s.id] === s.def ? '' : 'perf-triage__off'}">${s.label}${s.hint ? `<span class="perf-triage__hint">${s.hint}</span>` : ''}</label>
      </div>`).join('');
  }

  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
  function renderStats() {
    if (!statsEl || collapsed) return;
    const s = stats();
    statsEl.textContent =
      `FPS ${f1(s.fps)}   frame avg ${f1(s.avg)} ms\n` +
      `p95 ${f1(s.p95)} ms   worst ${f1(s.worst)} ms\n` +
      `hitches (last ~2s): ${s.jank}\n` +
      `main-thread scene work: ${f1(s.cpuAvg)} ms (max ${f1(s.cpuWorst)})\n` +
      `s2 word canvas redraws+uploads/s: ${s.s2redraw}\n` +
      (s.dpr ? `pixel ratio ${s.dpr.toFixed(2)}  buffer ${s.bufW}×${s.bufH}\n` : '') +
      (s.tier ? `auto tier ${s.tier}  bucket ${s.bucket}` : '');
  }

  function report() {
    const s = stats();
    const r = {};
    for (const [k, v] of Object.entries(s)) r[k] = typeof v === 'number' ? Math.round(v * 10) / 10 : v;
    const changed = Object.fromEntries(Object.entries(flags).filter(([k, v]) => k === 'res' ? v !== 1 : SWITCHES.find((x) => x.id === k)?.def !== v));
    return { url: location.pathname, ua: navigator.userAgent, screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, off: changed, stats: r };
  }

  function copyReport(btn) {
    const text = JSON.stringify(report());
    const done = () => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy report'; }, 1200); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => prompt('Copy:', text));
    else prompt('Copy:', text);
  }

  if (active) {
    save();
    if (document.body) build();
    else document.addEventListener('DOMContentLoaded', build, { once: true });
  }

  const api = {
    active,
    flags,
    set,
    /** fn(id, value), called when a switch moves. */
    onChange(fn) { hooks.add(fn); },
    /** Main-thread ms spent in one scene frame. */
    recordCpu(ms) { cpu[cHead] = ms; cHead = (cHead + 1) % N; cCount = Math.min(N, cCount + 1); },
    count(key, n = 1) { if (key in counters) counters[key] += n; },
    /** Extra values for the readout (pixel ratio, buffer size, tier). */
    setExtra(fn) { extra = fn; },
    stats,
    report,
  };
  window.__triage = api;
  return api;
}
