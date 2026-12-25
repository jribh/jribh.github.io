// The loading screen's bar: a faint track under the logo, and a white bar inside it that fills as the scene
// arrives. It shows the real progress, by parts: the head's model by its bytes (most of the wait), the lighting
// file by its bytes, the scene's files by count (a file counts once it is parsed), and the scene being ready to
// draw. It never goes back, and only reaches the end once everything is in; `whenFull` waits for it to get
// there, so a full bar under the logo is what the scene opens from.
//
// Pacing, so the wait feels shorter and never looks stuck:
// - It keeps behind the logo's drawing (`gate`, logoTestAnim.js), so the two finish together: with the files
//   cached, a bar that filled at once and then sat full under a logo still drawing read as a hang.
// - A small step at once (the page has seen you), then progress shown on an accelerating curve: a bar that
//   speeds up toward the end feels quicker than an even one, and the end is what's remembered.
// - It never stops: while a file is still on its way it creeps on a little ahead of the real figure, slowing as it
//   goes (it can't pass the gate, nor the end).
// - The last stretch is a sprint, an accelerating run into the end, rather than a crawl.
//
// The fill is a CSS transition on transform, not a script animation, so it keeps moving on the compositor while
// the page is busy (the model's parse holds a phone's main thread for a moment). A linear transition, restarted
// at each new figure from wherever it is, chases the figure smoothly without jumps.

const WEIGHTS = { model: 0.72, hdri: 0.05, files: 0.11, ready: 0.12 };
// If a server sends no length, the model's size as built (head_packed.glb), so the bar still moves with it.
const MODEL_BYTES_GUESS = 2.2e6;
const CHASE_S = 0.45;
const START = 0.05;        // shown at once
const CURVE = 1.35;        // shown = START + (1 - START) * real ^ CURVE: slower early, quicker late
const LEAD = 0.05;         // how far the creep may run ahead of the real figure
const GATE_FROM = 0.08;    // the gate: from this...
const GATE_TO = 0.92;      // ...to this as the logo draws, then the end once it's drawn
const TICK_MS = 90;

/**
 * @param {HTMLElement} parent
 * @param {object} [o]
 * @param {boolean} [o.reducedMotion]
 * @param {() => number} [o.gate]  the logo's drawing, 0..1 (1 once drawn)
 */
export function createLoadBar(parent, { reducedMotion = false, gate = () => 1 } = {}) {
  let track = parent.querySelector('.loading-overlay__bar');
  if (!track) {
    track = document.createElement('div');
    track.className = 'loading-overlay__bar';
    track.innerHTML = '<div class="loading-overlay__progress"></div>';
    parent.appendChild(track);
  }
  const fill = track.firstElementChild;
  // It is in the page and has crept a little by itself (styles.css): on from there.
  const crept = new DOMMatrixReadOnly(getComputedStyle(fill).transform).a || 0;
  fill.style.animation = 'none';
  fill.style.transform = `scaleX(${crept.toFixed(4)})`;
  void fill.offsetWidth;
  const chase = reducedMotion ? 'none' : `transform ${CHASE_S}s linear`;
  fill.style.transition = chase;

  const parts = { model: 0, hdri: 0, files: 0, ready: 0 };
  let shown = crept, creep = 0, full = false, timer = 0;
  let resolveFull;
  const whenFull = new Promise((r) => { resolveFull = r; });

  function show(t, transition) {
    shown = t;
    if (transition !== undefined) fill.style.transition = transition;
    fill.style.transform = `scaleX(${t.toFixed(4)})`;
  }

  function finish() {
    full = true;
    clearInterval(timer);
    if (reducedMotion) { show(1); resolveFull(); return; }
    // The sprint: quicker over a shorter way, starting at a walk and running into the end.
    const s = 0.28 + 0.55 * (1 - shown);
    show(1, `transform ${s.toFixed(2)}s cubic-bezier(0.35, 0.1, 0.7, 0.35)`);
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolveFull(); } };
    fill.addEventListener('transitionend', done, { once: true });
    setTimeout(done, s * 1000 + 250); // in case the transition never runs (hidden tab)
  }

  function update() {
    if (full) return;
    let real = 0;
    for (const k in WEIGHTS) real += WEIGHTS[k] * Math.max(0, Math.min(1, parts[k]));
    const g = Math.max(0, Math.min(1, gate()));
    if (parts.ready >= 1 && g >= 1) { finish(); return; }
    const paced = START + (1 - START) * Math.pow(Math.min(real, 0.97), CURVE);
    // The creep: a little ahead of the real figure, easing in so it slows as it goes.
    creep += (LEAD - creep) * 0.03;
    const cap = Math.min(0.96, g >= 1 ? 1 : GATE_FROM + (GATE_TO - GATE_FROM) * g);
    const t = Math.min(cap, paced + creep);
    // Small steps are left for the next one, so the transition isn't restarted for every packet.
    if (t - shown < 0.004) return;
    show(t);
  }

  /** A part's share done, 0..1. */
  function set(part, f) {
    if (!(part in parts)) return;
    parts[part] = Math.max(parts[part], Number.isFinite(f) ? f : 0);
    update();
  }

  /** An XHR progress event's handler for a part (bytes; a guess at the size when the server sends none). */
  function bytes(part, guess = MODEL_BYTES_GUESS) {
    return (e) => {
      if (!e || !e.loaded) return;
      const total = e.lengthComputable && e.total ? e.total : guess;
      set(part, Math.min(e.loaded / total, e.lengthComputable ? 1 : 0.95));
    };
  }

  // The gate and the creep move on their own, so the bar is looked at on a clock too.
  timer = setInterval(update, TICK_MS);
  requestAnimationFrame(update);

  return { set, bytes, whenFull, el: track };
}
