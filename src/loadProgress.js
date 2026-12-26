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
// - The last stretch is a sprint, an accelerating run into the end, rather than a crawl, and what it opens (`whenFull`) starts as it
//   comes in, not after: a full bar standing still reads as a hang.
//
// The fill is a CSS transition on transform, not a script animation, so it keeps moving on the compositor while the page is
// busy. A clock works out where the bar is and how fast it goes (it speeds up and slows down, it never jumps), and sends it on
// from there at that speed for a while longer than until the next look: if the page is held up, it just goes on.

const WEIGHTS = { model: 0.72, hdri: 0.05, files: 0.11, ready: 0.12 };
// If a server sends no length, the model's size as built (head_packed.glb), so the bar still moves with it.
const MODEL_BYTES_GUESS = 2.2e6;
const EASE = 9;            // how closely the bar follows the figure (1/s): a jump in it takes the bar about half a second
const AHEAD_S = 0.4;       // how far ahead it is sent, at the speed it has...
const PAST = 0.07;         // ... and at most this far past the figure
const LANDS_S = 0.14;      // whenFull comes this long before the bar is full
const START = 0.05;        // shown at once (or as far as it has crept by itself)
const CURVE = 1.35;        // shown = start + (1 - start) * real ^ CURVE: slower early, quicker late
const LEAD = 0.05;         // how far the creep may run ahead of the real figure
const GATE_FROM = 0.08;    // the gate: from this...
const GATE_TO = 0.92;      // ...to this as the logo draws, then the end once it's drawn
const TICK_MS = 90;

/**
 * @param {HTMLElement} parent
 * @param {object} [o]
 * @param {boolean} [o.reducedMotion]
 * @param {() => number} [o.gate]  the logo's drawing and its rest, 0..1
 * @param {() => boolean} [o.drawn]  whether the logo is drawn: from then on the bar may run into the end
 */
export function createLoadBar(parent, { reducedMotion = false, gate = () => 1, drawn = () => true } = {}) {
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
  const start = Math.max(START, crept);
  fill.style.animation = 'none';
  fill.style.transform = `scaleX(${crept.toFixed(4)})`;
  void fill.offsetWidth;
  fill.style.transition = 'none';

  const parts = { model: 0, hdri: 0, files: 0, ready: 0 };
  let at = crept, speed = 0, way = 0, looked = performance.now(), creep = 0, full = false, timer = 0;
  let resolveFull;
  const whenFull = new Promise((r) => { resolveFull = r; });

  function show(t, transition) {
    fill.style.transition = transition;
    fill.style.transform = `scaleX(${t.toFixed(4)})`;
  }

  function finish() {
    full = true;
    clearInterval(timer);
    if (reducedMotion) { show(1, 'none'); resolveFull(); return; }
    // The sprint: quicker over a shorter way, on from the speed it has and running into the end.
    const left = Math.max(0.02, 1 - at), s = 0.26 + 0.4 * left;
    const slope = Math.max(0.1, Math.min(0.9, speed * s / left));
    show(1, `transform ${s.toFixed(2)}s cubic-bezier(0.35, ${(0.35 * slope).toFixed(3)}, 0.7, 0.4)`);
    setTimeout(resolveFull, (s - LANDS_S) * 1000);
  }

  function update() {
    if (full) return;
    const now = performance.now(), dt = Math.min(1, (now - looked) / 1000);
    looked = now;
    // Where it has got to since: on at its speed, for as long as it was sent.
    at += Math.min(speed * dt, way);
    let real = 0;
    for (const k in WEIGHTS) real += WEIGHTS[k] * Math.max(0, Math.min(1, parts[k]));
    const g = Math.max(0, Math.min(1, gate()));
    if (parts.ready >= 1 && drawn()) { finish(); return; }
    const paced = start + (1 - start) * Math.pow(Math.min(real, 0.97), CURVE);
    // The creep: a little ahead of the real figure, easing in so it slows as it goes.
    creep += (LEAD - creep) * Math.min(1, 0.33 * dt);
    const cap = Math.min(0.96, g >= 1 ? 1 : GATE_FROM + (GATE_TO - GATE_FROM) * g);
    const to = Math.max(at, Math.min(cap, paced + creep));
    if (reducedMotion) { at = to; show(at, 'none'); return; }
    // (A critically damped spring's speed, in small steps, as the clock isn't even.)
    for (let left = Math.max(dt, 0.016), p = at; left > 0; left -= 0.016) { speed = Math.max(0, speed + (EASE * EASE * (to - p) - 2 * EASE * speed) * 0.016); p += speed * 0.016; }
    // (Not far past the figure, however fast it goes: held up there, it would stand near the end.)
    way = speed > 0.001 ? Math.min(speed * AHEAD_S, Math.max(0, Math.min(0.96, to + PAST) - at)) : 0;
    if (way > 0) show(at + way, `transform ${(way / speed).toFixed(3)}s linear`);
  }

  /** A part's share done, 0..1. */
  function set(part, f) {
    if (!(part in parts)) return;
    parts[part] = Math.max(parts[part], Number.isFinite(f) ? f : 0);
    if (part === 'ready') update();
  }

  /** An XHR progress event's handler for a part (bytes; a guess at the size when the server sends none). */
  function bytes(part, guess = MODEL_BYTES_GUESS) {
    return (e) => {
      if (!e || !e.loaded) return;
      const total = e.lengthComputable && e.total ? e.total : guess;
      set(part, Math.min(e.loaded / total, e.lengthComputable ? 1 : 0.95));
    };
  }

  timer = setInterval(update, TICK_MS);
  requestAnimationFrame(update);

  return { set, bytes, whenFull, el: track };
}
