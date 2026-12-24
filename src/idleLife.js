// The head at rest: what it does when nothing is asked of it. One small mind rather than several timers, so the eyes,
// the lids, the head, the shoulders and the face move together and for the same reason, with stillness in between.
//
// - Attention. Mostly it is with the visitor, eyes straight ahead. Now and then it looks away for a moment (to a side,
//   up in thought, down, or to where the cursor was left) and comes back. The eyes jump there first; the head follows
//   with a share of the turn, slower, while the eyes turn back by as much, so they stay on what they look at. A blink
//   often goes with the jump, and sometimes the face says something about it.
// - Posture. A head holds still and shifts its weight now and then; it doesn't wander. Every so often it settles into
//   a slightly different set (turn, height, tilt) and stays there, with the eyes still on the visitor. Under it is a
//   sway of a fifth of a degree, so it never freezes.
// - Breath. In faster than out, a pause at the bottom, no two alike, and a deeper one with a slow way out every minute
//   or two. The shoulders lead and the head trails them.
// - The face: small looks from the face rig (headExpressions.js), one at a time, never at the same time as the above
//   calls for something else.
//
// While the visitor moves the cursor the head is theirs: no looking away, only the posture, the breath and, more
// rarely, the face. Reduced motion: an even breath, nothing else.
//
// Everything here is a target or a layer: main.js adds the head's layer to the bone after the look's spring, eyeLook.js
// adds the eyes'. Cost: a few dozen operations a frame on the CPU.

// Looking away (degrees, screen right and up).
const AWAY = {
  right: [5.5, 10], up: [1, 3.2], down: [1.2, 3.2],
  head: [0.3, 0.45],       // the head's share of the turn
  hold: [1, 2.4],          // s there
  second: 0.3,             // chance of a second place near the first before coming back
  cursor: 0.3,             // chance of looking to where the cursor rests
};
const CURSOR_REACH = { right: 11, up: 4 }; // the same, for a cursor at the screen's edge
// The posture's range (degrees), and how far a new one must be from the last.
const POSTURE = { right: 1.1, up: 0.55, tilt: 1.1, apart: 0.7 };
const SWAY = { right: 0.2, up: 0.14, tilt: 0.12 };
const SACCADE = 32;        // 1/s: the eyes' jump
const HEAD_SPRING = 3.4;   // 1/s: the head after the eyes (most of the way in a second)
const POSTURE_SPRING = 1.7; // 1/s: a shift of posture (about two and a half seconds)

// s between one thing and the next: at rest, and while the visitor moves the cursor. And the first after they stop.
const EVERY = { idle: [6, 12.5], engaged: [9, 17], after: [2.5, 4.5] };
// What comes next, by chance: looking away, a shift of posture, a look on the face.
const ACTS = { idle: { away: 0.5, posture: 0.27, face: 0.23 }, engaged: { away: 0, posture: 0.45, face: 0.55 } };
const FACE = { lift: 0.24, wonder: 0.28, soften: 0.28, press: 0.2 };

// The breath: s for one, how deep (1: as usual), and its shape (shares of the time: in, out; the rest is the pause).
const BREATH = { every: [4.3, 5.7], depth: [0.8, 1.1], in: 0.4, out: 0.45 };
const SIGH = { after: [60, 110], every: 7, depth: 1.4, in: 0.36, out: 0.52 };
const BREATH_EASE_IN = 2;  // s
const HEAD_LAG = 0.25;     // s: the head behind the shoulders

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

export function createIdleLife({ reducedMotion = false, random = Math.random } = {}) {
  const rand = (a, b) => a + random() * (b - a);
  const pick = (chances) => {
    let r = random() * Object.values(chances).reduce((s, p) => s + p, 0);
    for (const [k, p] of Object.entries(chances)) if ((r -= p) < 0) return k;
    return Object.keys(chances)[0];
  };

  // This frame: head (degrees: screen right, up, the crown's tilt to the right), eyes (degrees from straight ahead, on
  // top of the head), breath (shoulders and head: -0.5..0.5 for a usual one; inhale: the flow in, 0..1).
  const out = { head: { right: 0, up: 0, tilt: 0 }, eyes: { right: 0, up: 0 }, breath: { shoulders: 0, head: 0, inhale: 0 } };

  // ---- attention
  let away = null;                       // { left, again }: looking away, s until it ends
  let clock = 0, next = rand(5, 8), wasIdle = false, side = random() < 0.5 ? 1 : -1, lastFace = null;
  const gaze = { right: 0, up: 0 };      // where it looks
  const eyesAt = { right: 0, up: 0 };    // ... and the eyes' jump there
  const turn = { right: 0, up: 0 };      // the head's share of it
  const posture = { right: 0, up: 0, tilt: 0 };
  const lean = { v: 0 };                 // the tilt that goes with looking away
  const spring = () => ({ x: 0, v: 0 });
  const S = { right: spring(), up: spring(), tilt: spring(), pRight: spring(), pUp: spring(), pTilt: spring() };
  let calmNow = 0, on = 1; // (from none: it comes in as the head takes over from the intro, whose pose is dead straight)
  const later = [];                      // [s, what]: what follows a beat after

  function step(s, to, omega, dt) { // critically damped, exact at any frame time
    const j0 = s.x - to, j1 = s.v + omega * j0, e = Math.exp(-omega * dt);
    s.x = to + (j0 + j1 * dt) * e;
    s.v = (s.v - omega * j1 * dt) * e;
    return s.x;
  }

  function lookAt(right, up) {
    gaze.right = right; gaze.up = up;
    const share = rand(...AWAY.head);
    turn.right = right * share; turn.up = up * share;
  }
  function lookAway(cursor, face) {
    const far = cursor ? Math.hypot(cursor.x, cursor.y) : 0;
    if (far > 0.3 && random() < AWAY.cursor) lookAt(cursor.x * CURSOR_REACH.right, -cursor.y * CURSOR_REACH.up);
    else {
      if (random() < 0.7) side = -side;
      const up = random() < 0.55;
      lookAt(side * rand(...AWAY.right), up ? rand(...AWAY.up) : -rand(...AWAY.down));
      if (random() < 0.4) later.push([rand(0.15, 0.4), () => face?.express(up ? 'wonder' : 'think')]);
    }
    lean.v = Math.sign(gaze.right) * rand(-0.2, 0.8);
    if (random() < 0.5) face?.blinkWithGaze();
    away = { left: rand(...AWAY.hold), again: random() < AWAY.second };
  }
  function comeBack(face, noticed = false) {
    away = null;
    lookAt(0, 0);
    lean.v = 0;
    if (noticed) return; // (the cursor moved: the head goes to it)
    if (random() < 0.4) face?.blinkWithGaze();
    if (random() < 0.3) later.push([rand(0.2, 0.45), () => face?.express('lift')]);
    if (random() < 0.4) shiftPosture();
  }
  function shiftPosture() {
    for (let i = 0; i < 6; i++) {
      const p = { right: rand(-1, 1) * POSTURE.right, up: rand(-0.6, 1) * POSTURE.up, tilt: rand(-1, 1) * POSTURE.tilt };
      const far = Math.hypot(p.right - posture.right, p.up - posture.up, p.tilt - posture.tilt);
      if (far < POSTURE.apart && i < 5) continue;
      Object.assign(posture, p);
      return;
    }
  }

  /**
   * Per frame. idle: the cursor rests, has left, or there is none. calm: how much of it this part of the page takes
   * (0..1). hold: 0..1, everything back to the middle (the face rig). cursor: where it rests (-1..1 right and down) or
   * null. face: headExpressions.js (its `occupied`, `express` and `blinkWithGaze`).
   */
  function update(dt, { idle = true, calm = 1, hold = 0, cursor = null, face = null } = {}) {
    if (reducedMotion) return;
    dt = clamp(dt || 0, 0, 0.05);
    clock += dt;
    calmNow += (calm - calmNow) * (1 - Math.exp(-dt / 0.8));
    on = 1 - hold;

    for (let i = later.length - 1; i >= 0; i--) if ((later[i][0] -= dt) <= 0) later.splice(i, 1)[0][1]();
    if (idle && !wasIdle) next = Math.max(Math.min(next, EVERY.after[1]), rand(...EVERY.after));
    wasIdle = idle;
    if (away) {
      if (!idle || hold > 0) comeBack(face, true);
      else if ((away.left -= dt) <= 0) {
        if (away.again) {
          away.again = false; away.left = rand(0.6, 1.6);
          lookAt(gaze.right * rand(0.55, 1.15), gaze.up + rand(-1.2, 1.2));
        } else comeBack(face);
      }
    } else if (hold === 0) {
      next -= dt;
      if (next <= 0) {
        if (face?.occupied) next = rand(1.5, 3); // the visitor or the music has the face
        else {
          const act = pick(idle ? ACTS.idle : ACTS.engaged);
          if (act === 'away') lookAway(cursor, face);
          else if (act === 'posture') shiftPosture();
          else {
            const { [lastFace]: _, ...others } = FACE; // (never the same twice running)
            lastFace = pick(others);
            face?.express(lastFace);
          }
          next = rand(...(idle ? EVERY.idle : EVERY.engaged)) / Math.max(0.5, calmNow);
        }
      }
    }

    const k = 1 - Math.exp(-SACCADE * dt);
    eyesAt.right += (gaze.right - eyesAt.right) * k;
    eyesAt.up += (gaze.up - eyesAt.up) * k;
    const t = clock * TAU;
    const c = calmNow * on;
    const right = step(S.right, turn.right, HEAD_SPRING, dt) + step(S.pRight, posture.right, POSTURE_SPRING, dt)
      + SWAY.right * (0.6 * Math.sin(t / 7.3) + 0.4 * Math.sin(t / 3.1 + 1.3));
    const up = step(S.up, turn.up, HEAD_SPRING, dt) + step(S.pUp, posture.up, POSTURE_SPRING, dt)
      + SWAY.up * (0.6 * Math.sin(t / 8.9 + 0.4) + 0.4 * Math.sin(t / 3.7 + 2.1));
    const tilt = step(S.tilt, lean.v, HEAD_SPRING * 0.8, dt) + step(S.pTilt, posture.tilt, POSTURE_SPRING * 0.85, dt)
      + SWAY.tilt * Math.sin(t / 9.7 + 0.8);
    out.head.right = right * c; out.head.up = up * c; out.head.tilt = tilt * c;
    // The eyes stay on what they look at: what the head has turned, they turn back.
    out.eyes.right = (eyesAt.right - right) * c;
    out.eyes.up = (eyesAt.up - up) * c;
  }

  // ---- breath
  const B = { t: 0, every: 4.8, depth: 1, in: BREATH.in, out: BREATH.out, trail: 0, gain: 0, sighIn: rand(...SIGH.after) * 0.6, sigh: false, let: false };
  function breathe(dt, face = null) {
    dt = clamp(dt || 0, 0, 0.1);
    B.gain = Math.min(1, B.gain + dt / BREATH_EASE_IN);
    B.t += dt; B.sighIn -= dt;
    if (B.t >= B.every) {
      B.t -= B.every;
      if (!reducedMotion) {
        B.sigh = B.sighIn <= 0; B.let = false;
        if (B.sigh) { B.sighIn = rand(...SIGH.after); B.every = SIGH.every; B.depth = SIGH.depth; B.in = SIGH.in; B.out = SIGH.out; }
        else { // (each a little like the last)
          B.every += (rand(...BREATH.every) - B.every) * 0.7; B.depth += (rand(...BREATH.depth) - B.depth) * 0.7;
          B.in = BREATH.in; B.out = BREATH.out;
        }
      }
    }
    const x = B.t / B.every;
    let lift = 0;
    if (x < B.in) lift = smooth(x / B.in);
    else if (x < B.in + B.out) lift = 1 - smooth(Math.pow((x - B.in) / B.out, 0.8)); // let go of, not pushed out
    lift *= B.depth;
    if (B.sigh && !B.let && x > B.in + 0.06) { B.let = true; if (!face?.occupied) face?.express('soften'); }
    B.trail += (lift - B.trail) * (1 - Math.exp(-dt / HEAD_LAG));
    out.breath.shoulders = (lift - 0.5) * B.gain;
    out.breath.head = (B.trail - 0.5) * B.gain;
    out.breath.inhale = x < B.in ? Math.sin(Math.PI * Math.pow(x / B.in, 0.85)) * B.depth * B.gain : 0;
  }

  return {
    out, update, breathe,
    get status() { return { away: !!away, next: +next.toFixed(1), gaze: { ...gaze }, posture: { ...posture }, sighIn: Math.round(B.sighIn), breath: +B.every.toFixed(1) }; },
    /** For looking at one thing at a time (the console): 'away' or 'posture'. */
    act(name, face) { if (name === 'away') lookAway(null, face); else shiftPosture(); },
  };
}
