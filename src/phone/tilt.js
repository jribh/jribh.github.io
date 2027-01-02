// Phones: which way the phone is held, and where the head looks by it: he keeps facing the visitor as they tilt it. iPhones let a page know
// only after a tap and a question of their own (the logo asks: logoCharm.js); elsewhere it is simply there.
//
// How the phone happens to be held counts as straight, and that follows along slowly, so it works lying in bed too. The angles are worked out as
// turns (quaternions): the three the browser gives jump about when a phone is held upright.
import { aside, ASIDE } from './loop.mjs';

const DEG = Math.PI / 180;
// How long until the way it is held counts as straight (s): at first at once (the tap itself tips the phone), then while it is held still, and
// while it turns (slower than so many degrees a second is still); degrees from there at most (then it comes along at once).
const STRAIGHT = { first: 0.2, for: 1.2, still: 1.2, moving: 9, slow: 5, most: 28 };
const STEADY_HAND = 1;                     // degrees that count for nothing: at rest he looks straight ahead, whatever the hand does
const FILM = { share: 0.8, most: 4 };      // the same for the film: further, and one sees that it is a picture being bent
const HEAD = { share: 1.2, most: 20 };     // the real head's turn: of the phone's, while that is small, and degrees at most (twice it was "too much", 2027-01-02; the most may stay)
// In the film he looks aside for a third of the time, always to the left: it read as how he rests. So much of that is taken back out: with the tilt, and without.
const STEADY = { on: 1, off: 0.7 }, FURTHEST = 25; // (degrees the film is moved at most)
const GLANCE = { up: 7, aside: 0, from: 0.05, to: 0.8 }; // up at the logo, when it is tapped (degrees, seconds)
const FOLLOWS = 5;                         // how quickly he follows (1/s)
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
  let listening = false, asked = false, free = false, straight = null, began = 0, last = null, turning = [0, 0], steady = STEADY.off, before = 0, lean = null, glanced = -1e9, clock = 0;
  const at = [0, 0], speed = [0, 0];

  function onTurn(e) {
    if (e.beta == null || e.gamma == null) return;
    if (!asked) free = true;
    const q = held(e), now = performance.now(), dt = Math.min(0.2, (now - before) / 1000);
    before = now;
    if (!straight) { straight = last = q; began = now; }
    // (Its turning evened out, so a hand's tremble counts as still.)
    if (dt > 0) { const by = leanOf(last, q); turning = turning.map((v, i) => v + (by[i] / dt - v) * (1 - Math.exp(-dt / 0.3))); last = q; }
    lean = leanOf(straight, q);
    const takes = now - began < STRAIGHT.for * 1000 ? STRAIGHT.first : Math.hypot(...turning) < STRAIGHT.slow ? STRAIGHT.still : STRAIGHT.moving;
    const far = Math.hypot(...lean), k = 1 - Math.exp(-dt * (1 / takes + Math.max(0, far - STRAIGHT.most)));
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
    /** He looks up at the logo for a moment. */
    glance() { glanced = clock; },
    /** The head's look, a step on: how far the film's picture of him turns ([to the right, up] in radians), and whether it is moving. film: how far
     *  into the loop that is (s). real: it is the real head that turns (live.js). straight_: none of the film's own look aside (there is a real head: it has none). lead: how far he still has to go (degrees). */
    step(dt, film, real = false, straight_ = false) {
      const { share, most } = real ? HEAD : FILM;
      clock += dt;
      const up = clock - glanced, looks = up > GLANCE.from && up < GLANCE.to, to = (lean || [0, 0]).map((v) => soft(Math.sign(v) * Math.max(0, Math.abs(v) - STEADY_HAND) * share, most));
      if (looks) { to[0] = GLANCE.aside; to[1] = Math.min(GLANCE.up, 1.5 * most); }
      for (const i of [0, 1]) { // (critically damped: main.js stepLook)
        const off = at[i] - to[i] * DEG, e = Math.exp(-FOLLOWS * dt), v = speed[i] + FOLLOWS * off;
        at[i] = to[i] * DEG + (off + v * dt) * e;
        speed[i] = (speed[i] - FOLLOWS * v * dt) * e;
        if (!lean && !looks && Math.abs(off) < 2e-4 && Math.abs(speed[i]) < 2e-4) at[i] = speed[i] = 0;
      }
      // (Not through the spring: it has to go with the film to the frame.)
      steady += ((lean || straight_ ? STEADY.on : STEADY.off) - steady) * (1 - Math.exp(-2 * dt));
      const back = steady * aside(Math.max(0, film)), end = FURTHEST * DEG, within = (v) => Math.max(-end, Math.min(end, v));
      return { steady, lead: to.map((v, i) => v - at[i] / DEG), at: [within(at[0] - back * ASIDE.right * DEG), within(at[1] - back * ASIDE.up * DEG)], moving: up < GLANCE.to || Math.hypot(...speed) > MOVES };
    },
  };
}
