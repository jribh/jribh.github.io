// The loading screen's bar: a faint track under the logo, and a white bar inside it that fills as the scene
// arrives. It shows the real progress, by parts: the head's model by its bytes (most of the wait), the lighting
// file by its bytes, the scene's files by count (a file counts once it is parsed), and the scene being ready to
// draw. It never goes back, and only reaches the end once everything is in; `whenFull` waits for it to get
// there, so a full bar under the logo is what the scene opens from.
//
// The fill is a CSS transition on transform, not a script animation, so it keeps moving on the compositor while
// the page is busy (the model's parse holds a phone's main thread for a moment). A linear transition, restarted
// at each new figure from wherever it is, chases the figure smoothly without jumps.

const WEIGHTS = { model: 0.72, hdri: 0.05, files: 0.11, ready: 0.12 };
// If a server sends no length, the model's size as built (head_packed.glb), so the bar still moves with it.
const MODEL_BYTES_GUESS = 2.2e6;
const CHASE_S = 0.45;

export function createLoadBar(parent, { reducedMotion = false } = {}) {
  const track = document.createElement('div');
  track.className = 'loading-overlay__bar';
  const fill = document.createElement('div');
  fill.className = 'loading-overlay__progress';
  track.appendChild(fill);
  parent.appendChild(track);
  fill.style.transition = reducedMotion ? 'none' : `transform ${CHASE_S}s linear`;

  const parts = { model: 0, hdri: 0, files: 0, ready: 0 };
  let shown = 0, full = false;
  let resolveFull;
  const whenFull = new Promise((r) => { resolveFull = r; });

  function update() {
    let t = 0;
    for (const k in WEIGHTS) t += WEIGHTS[k] * Math.max(0, Math.min(1, parts[k]));
    // Only the last part takes it to the very end.
    t = parts.ready >= 1 ? 1 : Math.min(t, 0.97);
    // Small steps are left for the next one, so the transition isn't restarted for every packet.
    if (t < 1 && t - shown < 0.005) return;
    if (t <= shown) return;
    shown = t;
    fill.style.transform = `scaleX(${t.toFixed(4)})`;
    if (t >= 1 && !full) {
      full = true;
      if (reducedMotion) { resolveFull(); return; }
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolveFull(); } };
      fill.addEventListener('transitionend', done, { once: true });
      setTimeout(done, CHASE_S * 1000 + 250); // in case the transition never runs (hidden tab)
    }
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

  return { set, bytes, whenFull, el: track };
}
