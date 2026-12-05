// What the eyes do over the page, written into faceParams (faceRig.js) each frame.
//
// The head reads as a machine, so its eyes behave like a sensor rather than a person's: no blinks.
// - Recalibration: every 8–14 s while it's awake and idle, the lids narrow a little, the glow flattens to a
//   slit and dips, then snaps back (fast in, a short hold, out). Off with prefers-reduced-motion.
// - Focus: while the eye lasers fire, the iris contracts and the lids narrow.
// - Sleep and wake: the glow powers down in steps as the Work section's veil covers the head, and boots back
//   up in steps as it clears, with a slight dilation. Tied to the scroll, so scrolling up runs it in reverse.
// - Standby: as CURTAINS DOWN comes up, the lids half-lower and the glow drops to a slow pulse. Never fully
//   closed. Also tied to the scroll.
//
// Console: window.__eyeMoments.enabled = false stops writing faceParams, to pose by hand.
import { faceParams } from './faceRig.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => v * v * (3 - 2 * v);
const range = (v, a, b) => smooth(clamp01((v - a) / (b - a)));

// Recalibration envelope, s
const RECAL_IN = 0.07, RECAL_HOLD = 0.09, RECAL_OUT = 0.16;
const RECAL_GAP_MIN = 8, RECAL_GAP_MAX = 14;

// Boot in three steps: each step's ramp takes the last quarter of its stretch, so the glow holds, then steps.
const BOOT_STEPS = 3;
function stepped(w) {
  if (w >= 1) return 1;
  const x = w * BOOT_STEPS, i = Math.floor(x);
  return (i + range(x - i, 0.75, 1)) / BOOT_STEPS;
}

export function createEyeMoments({ reduceMotionMQ } = {}) {
  let t = 0;
  let nextRecal = RECAL_GAP_MIN;
  let recalAt = -1;
  let focus = 0;
  let wake = 1;
  let standby = 0;
  // Where the Work section and CURTAINS DOWN sit on the page, cached like main.js's pageLayout(): reading
  // offsets every frame, after other scripts' style writes, would force a layout mid-frame.
  const layout = { at: -1e9, w: 0, h: 0, workTop: NaN, workBottom: NaN, curtainsBottom: NaN };
  const pageTop = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop || 0; return y; };
  function readLayout() {
    const now = performance.now();
    if (now - layout.at < 500 && layout.w === window.innerWidth && layout.h === window.innerHeight) return layout;
    layout.at = now; layout.w = window.innerWidth; layout.h = window.innerHeight;
    const work = document.querySelector('.content-section[data-section="5"]');
    const curtains = document.querySelector('.curtains-block');
    layout.workTop = work && work.offsetHeight ? pageTop(work) : NaN;
    layout.workBottom = layout.workTop + (work ? work.offsetHeight : 0);
    layout.curtainsBottom = curtains && curtains.offsetHeight ? pageTop(curtains) + curtains.offsetHeight : NaN;
    return layout;
  }

  // 1 awake, 0 asleep behind the Work section's veil (backgroundVeil.js covers the scene there).
  // Positions are on screen, in screen heights: page position minus the scroll.
  function wakeFromScroll(L, y, vh) {
    if (!Number.isFinite(L.workTop)) return 1;
    const top = (L.workTop - y) / vh, bottom = (L.workBottom - y) / vh;
    if (top > 0) return range(top, 0.15, 0.55);   // entering: powers down as the veil rises over the eyes
    return 1 - range(bottom, 0.1, 0.65);          // leaving: boots as the veil clears from below
  }

  function standbyFromScroll(L, y, vh) {
    if (!Number.isFinite(L.curtainsBottom)) return 0;
    // By its bottom edge: the block is the page's last thing, and on phones it never rises far up the screen.
    return 1 - range((L.curtainsBottom - y) / vh - 1.05, 0, 0.45);
  }

  function recalEnvelope() {
    if (recalAt < 0) return 0;
    const a = t - recalAt;
    if (a < RECAL_IN) { const k = a / RECAL_IN; return 1 - (1 - k) * (1 - k); }
    if (a < RECAL_IN + RECAL_HOLD) return 1;
    if (a < RECAL_IN + RECAL_HOLD + RECAL_OUT) { const k = (a - RECAL_IN - RECAL_HOLD) / RECAL_OUT; return 1 - k * k; }
    recalAt = -1;
    return 0;
  }

  const api = {
    enabled: true,
    get wake() { return wake; },
    get standby() { return standby; },
    /** Kick a recalibration now (console). */
    recalibrate() { recalAt = t; },
    /**
     * @param {number} dt seconds
     * @param {{ laser?: number, startup?: boolean, scrollY?: number }} o laser: 0..1 from the eye lasers;
     *   startup: intro running; scrollY: the page's scroll (main.js getCurrentScrollPosition(): on desktop the
     *   smooth scroll's, not window.scrollY)
     */
    update(dt, { laser = 0, startup = false, scrollY = 0 } = {}) {
      dt = Math.min(Math.max(dt || 0, 0), 0.1);
      t += dt;
      if (!api.enabled) return;
      if (startup) {
        // The intro turns the eyes on itself; stay neutral until it hands over.
        Object.assign(faceParams, { iris: 1, irisY: 1, lids: 0, glow: 1 });
        nextRecal = t + RECAL_GAP_MIN;
        return;
      }

      const vh = window.innerHeight || 1;
      const L = readLayout();
      wake = wakeFromScroll(L, scrollY, vh);
      standby = standbyFromScroll(L, scrollY, vh);

      const firing = laser > 0.05 ? 1 : 0;
      focus += (firing - focus) * (1 - Math.exp(-dt / (firing > focus ? 0.08 : 0.35)));

      const reduce = !!reduceMotionMQ?.matches;
      const idle = wake > 0.98 && standby < 0.02 && focus < 0.02 && !document.hidden;
      if (t >= nextRecal) {
        if (idle && !reduce && recalAt < 0) recalAt = t;
        nextRecal = t + (idle ? RECAL_GAP_MIN + Math.random() * (RECAL_GAP_MAX - RECAL_GAP_MIN) : 2);
      }
      const e = recalEnvelope();

      const boot = stepped(wake);
      const pulse = 0.5 + 0.5 * Math.sin(t * (Math.PI * 2 / 3.6));

      faceParams.lids = 0.28 * e + 0.18 * focus + 0.33 * standby;
      faceParams.iris = (1 - 0.3 * focus) * (1 - 0.35 * standby) * (1 + 0.15 * Math.sin(Math.PI * wake));
      faceParams.irisY = 1 - 0.8 * e;
      faceParams.glow = (0.06 + 0.94 * boot) * (1 - 0.3 * e) * (1 - standby * (0.62 - 0.14 * pulse));
    },
  };
  return api;
}
