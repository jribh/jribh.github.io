// Phones: which way the phone is held, and where the head looks by it: he keeps facing the visitor as they tilt it. iPhones let a page know
// only after a tap and a question of their own (the logo asks: logoCharm.js); elsewhere it is simply there.
//
// How the phone happens to be held counts as straight, and that follows along slowly, so it works lying in bed too. The angles are worked out as
// turns (quaternions): the three the browser gives jump about when a phone is held upright.
const DEG = Math.PI / 180;
const STRAIGHT = { takes: 7, most: 26 };   // s until the way it is held counts as straight; degrees from there at most (then it comes along at once)
const HEAD = { share: 0.6, most: 9 };     // the head's turn: of the phone's, and degrees at most (more, and the film, which has one view of him, stretches)
const GLANCE = { up: 5, aside: 0, from: 0.05, to: 0.8 }; // up at the logo, when it is tapped (degrees, seconds)
const FOLLOWS = 7;                         // how quickly he follows (1/s)
const MOVES = 1.5 * DEG;                   // turning faster than this (a second), he needs every frame

const soft = (v, most) => most * Math.tanh(v / most);

function held({ alpha, beta, gamma }) {
  const [a, b, c] = [alpha || 0, beta, gamma].map((v) => v * DEG / 2), [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  return [sb * cc * ca - cb * sc * sa, cb * sc * ca + sb * cc * sa, cb * cc * sa + sb * sc * ca, cb * cc * ca - sb * sc * sa];
}
/** Where the visitor is, seen from a phone that was turned from q0 to q (degrees: to its right, up). */
export function leanOf(q0, q) {
  const [ax, ay, az, aw] = [-q0[0], -q0[1], -q0[2], q0[3]], [bx, by, bz, bw] = q;
  const x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  const front = Math.max(0.05, 1 - 2 * (x * x + y * y));
  return [Math.atan2(2 * (x * z - w * y), front) / DEG, Math.atan2(2 * (y * z + w * x), front) / DEG];
}

export function createTilt() {
  const Sensor = window.DeviceOrientationEvent;
  let listening = false, asked = false, free = false, straight = null, before = 0, lean = null, glanced = -1e9, clock = 0;
  const at = [0, 0], speed = [0, 0];

  function onTurn(e) {
    if (e.beta == null || e.gamma == null) return;
    if (!asked) free = true;
    const q = held(e), now = performance.now(), dt = Math.min(0.2, (now - before) / 1000);
    before = now;
    if (!straight) straight = q;
    lean = leanOf(straight, q);
    const far = Math.hypot(...lean), k = 1 - Math.exp(-dt * (1 / STRAIGHT.takes + Math.max(0, far - STRAIGHT.most)));
    const same = straight.reduce((s, v, i) => s + v * q[i], 0) < 0 ? -1 : 1, next = straight.map((v, i) => v + (same * q[i] - v) * k), long = Math.hypot(...next);
    straight = next.map((v) => v / long);
  }
  function listen() { if (Sensor) { window.removeEventListener('deviceorientation', onTurn); listening = true; straight = null; window.addEventListener('deviceorientation', onTurn); } }

  return {
    /** Whether the visitor has to allow it: there is a question for it, and nothing has come without (Chrome has the question, but tells without it). */
    get asks() { return typeof Sensor?.requestPermission === 'function' && !free; },
    get on() { return listening && !!lean; },
    /** Where they are (degrees: to the right, up), or null. */
    get lean() { return lean; },
    /** Listens: where nobody has to be asked, it begins. */
    start: listen,
    /** Asks; only right inside a tap. Resolves to whether it may. */
    async ask() {
      try { if (await Sensor.requestPermission() === 'granted') { asked = true; listen(); return true; } } catch { /* (an app's own browser may not know the question) */ }
      return false;
    },
    stop() { listening = asked = false; lean = null; window.removeEventListener('deviceorientation', onTurn); },
    /** He looks up at the logo for a moment. */
    glance() { glanced = clock; },
    /** The head's look, a step on: [to the right, up] in radians, and whether it is moving. */
    step(dt) {
      clock += dt;
      const up = clock - glanced, looks = up > GLANCE.from && up < GLANCE.to, to = (lean || [0, 0]).map((v) => soft(v * HEAD.share, HEAD.most));
      if (looks) { to[0] = GLANCE.aside; to[1] = GLANCE.up; }
      for (const i of [0, 1]) { // (critically damped: main.js stepLook)
        const off = at[i] - to[i] * DEG, e = Math.exp(-FOLLOWS * dt), v = speed[i] + FOLLOWS * off;
        at[i] = to[i] * DEG + (off + v * dt) * e;
        speed[i] = (speed[i] - FOLLOWS * v * dt) * e;
        if (!lean && !looks && Math.abs(off) < 2e-4 && Math.abs(speed[i]) < 2e-4) at[i] = speed[i] = 0;
      }
      return { at, moving: up < GLANCE.to || Math.hypot(...speed) > MOVES };
    },
  };
}
