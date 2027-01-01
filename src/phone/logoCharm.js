// Phones: the logo above the head, as a small solid piece hanging there. Once the head has come up it swings as if it had been flicked,
// then drifts, slowly and never twice the same, and its colours go round with it: to catch the eye and look like a thing to touch.
// A tap sends it round once, and the head looks up at it; on an iPhone it also asks whether the page may know how the phone is held (tilt.js).
// With that, logo and head both keep facing the visitor as they tilt the phone.
//
// It is drawn in a canvas of its own (the page's <img> stays under it, for where this can't be drawn), as a solid: the outlines are
// turned once, on the graphics chip, into a field that says how far each place is from the nearest edge and which way that edge
// faces; a ray for each pixel then finds the front, the rounded edge or the side, and goes on into it. It is frosted opal: matte, white
// at heart, with a thin film's pale colours (rose, peach, ice, lilac: what section 2's prism has, without its green) where it is thick, and the edges of its
// back showing through the front. Nothing on it mirrors: metal was turned down ("too grey and metallic"), and so were white letters with
// polished edges ("weirdly shiny", 2027-01-01). The fronts are very slightly domed, all together, so the colours run over the logo
// as over one piece.
import { program, target } from './gl.js';

// The piece (the logo's own units: it is 150 wide, a stroke 14).
const SOLID = { half: 10, round: 2.8 }; // half as thick as it is; how far its edges are rounded
const DOME = 0.2;              // how far the fronts' normal leans at the logo's edge
const ROOM = 1.5;              // the canvas, in the logo's widths: room to swing in, and for the glow
const WIDE = 46;               // how far out its glow is known (logo units)
const FIELD = 512, REACH = 8;  // the field's size; how far from an edge it knows (logo units)

// The movement (degrees, seconds).
const SWING = { by: [-24, 7, -2.6], beat: 0.64, dies: 0.85, lasts: 2.8 }; // turned about the upright axis, nodding, tilted; a swing there and back
// Its glow: it swells as the logo appears, is at its most as it swings, and leaves a trace that breathes; a tap brightens it again (0..1; seconds).
const GLOW = { comes: 1.2, most: 1, goes: 2.6, rest: 0.16, breath: 6, tap: 0.6 };
const ROUND = { spring: 6.2, damp: 0.74, lasts: 2.5 };                   // a tap: once round, quickly, a little past it and back (1/s, 1: not past it)
const DRIFT = { by: [7, 4, 0.8], takes: [7, 11, 13] };                    // ... and how long each of the three takes
const AGAIN = { after: 8, times: 2, much: 0.5 };                          // reminders: smaller swings, while nobody has scrolled
const TINT = { takes: 17, by: 0.16 };                                     // the colours wander by themselves too, so they never come twice alike
const LEAN = { most: [24, 15], spring: 9, damp: 0.5, calm: 0.35 };         // with the phone's tilt: turned and nodding at most; how it swings into place (1/s, 1: not past it); what is left of the drift
const DRIFT_FPS = 30;          // (slow as it is, that is enough; a swing has every frame)
const RESUME = 400;            // ms the page rests before it moves on

const MAX = 180;               // edges, at most
const FIELD_FRAG = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform vec4 uEdge[${MAX}];
uniform float uCount, uRedFrom, uReach, uRoom; // (the red piece's edges come last)
void main() {
  vec2 p = 75.0 + (vec2(vUv.x, 1.0 - vUv.y) - 0.5) * 150.0 * uRoom, to = vec2(0.0, 1.0);
  float best = 1e9, red = 0.0;
  bool inside = false;
  for (int i = 0; i < ${MAX}; i++) {
    if (float(i) >= uCount) break;
    vec2 a = uEdge[i].xy, b = uEdge[i].zw, e = b - a, w = p - a;
    vec2 v = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    float d = dot(v, v);
    if (d < best) { best = d; to = v; red = step(uRedFrom, float(i)); }
    if ((a.y > p.y) != (b.y > p.y) && p.x < e.x * (p.y - a.y) / e.y + a.x) inside = !inside;
  }
  float d = sqrt(best), s = inside ? -1.0 : 1.0;
  vec2 n = s * to / max(d, 1e-4);
  o = vec4(0.5 - 0.5 * clamp(s * d / uReach, -1.0, 1.0), vec2(n.x, -n.y) * 0.5 + 0.5, red);
}`;

const u = (v) => (v / 75).toFixed(5); // the logo's units as the shader's: 1 is half the logo
const FRAG = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uField, uWide; // (uWide: the same, reaching further out)
uniform vec3 uX, uY, uZ;   // the logo's axes, as they hang
uniform float uGlow;       // its light, 0..1
uniform float uPx, uTint;  // a pixel; where in its colours the film is
const float HALF = ${u(SOLID.half)}, ROUND = ${u(SOLID.round)}, FAR = 7.0;

vec4 field(vec2 p) { return textureLod(uField, p * 0.5 + 0.5, 0.0); }
float away(vec4 f) { return (0.5 - f.r) * 2.0 * ${u(REACH)}; }
float solid(float d, float z) {
  vec2 w = vec2(d, abs(z) - HALF) + ROUND;
  return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - ROUND;
}
vec3 hung(vec3 n) { return n.x * uX + n.y * uY + n.z * uZ; }

// The colours of a thin film: rose, peach, ice, lilac and round again, with its green left out (beside the red it looked sickly).
// They go round as it turns, and across it.
vec3 film(float x) {
  vec3 w = 0.5 + 0.5 * cos(6.2832 * (x - vec3(0.0, 0.30, 0.62)));
  w = w * w * w;
  return (w.x * vec3(1.0, 0.34, 0.60) + w.y * vec3(1.0, 0.54, 0.50) + w.z * vec3(0.36, 0.60, 1.0)) / (w.x + w.y + w.z);
}

// Beside it, a light of its own: close in always a little, and wide as it glows. By the plane it lies in.
vec4 halo(vec3 a, vec3 d) {
  vec2 p = a.xy - d.xy * a.z / (abs(d.z) < 0.05 ? 0.05 : d.z), box = smoothstep(vec2(1.45), vec2(1.2), abs(p));
  vec4 f = textureLod(uWide, p / ${ROOM.toFixed(2)} * 0.5 + 0.5, 0.0);
  float far = max(0.0, (0.5 - f.r) * 2.0 * ${u(WIDE)}), edge = 1.0 - smoothstep(${u(WIDE * 0.45)}, ${u(WIDE * 0.95)}, far);
  float light = 0.13 * exp(-22.0 * far) + uGlow * (0.30 * exp(-13.0 * far) + 0.20 * exp(-4.2 * far));
  vec3 tint = mix(vec3(1.0, 0.72, 0.68), film(0.30 * (p.x + 0.7 * p.y) + 1.25 * uZ.x - 0.95 * uZ.y + uTint), 0.45);
  // (The red piece's share runs out softly: by whichever piece is nearest, its glow ended in a line.)
  float red = length(max(abs(p - vec2(${((132.4 - 75) / 75).toFixed(3)}, ${((75 - 33.9) / 75).toFixed(3)})) - vec2(0.097, 0.188), 0.0));
  vec3 c = mix(tint, vec3(1.0, 0.22, 0.14), 0.85 * exp(-9.0 * max(0.0, red - far))) * light * edge * box.x * box.y * smoothstep(0.1, 0.6, abs(uZ.z));
  return vec4(c, max(c.r, max(c.g, c.b)));
}

vec4 look(vec2 s) {
  vec3 from = vec3(0.0, 0.0, FAR), v = normalize(vec3(s, 0.0) - from);
  vec3 a = vec3(dot(from, uX), dot(from, uY), dot(from, uZ)), d = vec3(dot(v, uX), dot(v, uY), dot(v, uZ));
  // (From where the ray enters the box it is in to where it leaves: also edge on, and from behind, as it goes round.)
  vec3 each = 1.0 / mix(d, vec3(1e-5), lessThan(abs(d), vec3(1e-5))), one = (-vec3(1.12, 1.12, HALF) - a) * each, two = (vec3(1.12, 1.12, HALF) - a) * each;
  vec3 in3 = min(one, two), out3 = max(one, two);
  float t = max(in3.x, max(in3.y, in3.z)), end = min(out3.x, min(out3.y, out3.z));
  if (t > end) return halo(a, d);
  for (int i = 0; i < 48; i++) {
    vec3 p = a + d * t;
    vec4 f = field(p.xy);
    float e = solid(away(f), p.z);
    if (e < 0.0015) {
      float red = f.a;
      vec2 out2 = normalize(f.gb * 2.0 - 1.0), w = max(vec2(away(f), abs(p.z) - HALF) + ROUND, 0.0) + vec2(0.0, 1e-5);
      vec3 own = normalize(vec3(out2 * w.x, p.z < 0.0 ? -w.y : w.y) + vec3(${DOME.toFixed(2)} * p.xy, 0.0) * w.y);
      own -= d * max(dot(own, d) + 0.04, 0.0); // (an edge that just turns away from us is seen side on, not from behind: it showed as dots)
      vec3 n = hung(normalize(own));
      float facing = clamp(-dot(n, v), 0.0, 1.0);
      // Into it, to the back: how near its walls the light passes on the way, and how near the back's own outline it comes out.
      vec3 in_ = refract(d, own, 0.72), q = p;
      float walls = 0.0, back = 0.0, go = 2.0 * HALF / (4.0 * max(abs(in_.z), 0.35));
      for (int k = 0; k < 4; k++) {
        q += in_ * go;
        back = exp(-abs(away(field(q.xy))) * 24.0);
        walls += 0.25 * back;
      }
      // Matte: one wide, soft lamp high on the left, and no reflections.
      float lamp = 0.5 + 0.5 * dot(n, normalize(vec3(-0.42, 0.72, 0.56))), side = 1.0 - smoothstep(0.25, 0.95, facing);
      float turned = 1.1 * n.x - 0.8 * n.y + 0.26 * (p.x + 0.7 * p.y) + uTint;
      vec3 tint = film(turned), inner = film(turned + 0.33);
      // White at heart, coloured where it is thick: in the middle of a stroke, and down its sides, where we look along it.
      float core = 1.0 - min(1.0, 1.15 * walls);
      vec3 milk = mix(vec3(1.0, 0.985, 0.98), 0.30 + 0.70 * tint, 0.07 + 0.26 * core * (1.0 - side) + 0.62 * side);
      vec3 glass = mix(vec3(1.0, 0.30, 0.22), vec3(0.86, 0.08, 0.10), core);
      // Its back's edges show through the front, soft and coloured, and slide behind it as it turns.
      float seen = back * (1.0 - back * back * 0.55) * (1.0 - side) * smoothstep(0.02, 0.07, -away(f));
      milk = mix(milk, 0.16 + 0.84 * inner, 0.85 * seen);
      glass = mix(glass, vec3(1.0, 0.42, 0.34), 0.7 * seen);
      vec3 c = mix(milk, glass, red) * mix(0.74 + 0.30 * lamp, 0.62 + 0.42 * lamp, side);
      // The red light below comes through its lower edges.
      c += vec3(0.40, 0.06, 0.05) * side * max(-n.y, 0.0);
      return vec4(c * (1.0 + 0.10 * uGlow), 1.0);
    }
    t += max(e, 0.002);
    if (t > end) break;
  }
  return halo(a, d);
}

void main() {
  vec2 s = (vUv * 2.0 - 1.0) * ${ROOM.toFixed(2)};
  o = 0.25 * (look(s + uPx * vec2(-0.125, -0.375)) + look(s + uPx * vec2(0.375, -0.125)) + look(s + uPx * vec2(0.125, 0.375)) + look(s + uPx * vec2(-0.375, 0.125)));
  o.rgb = min(o.rgb, 1.0);
}`;

/** The logo's outlines (the page's own symbol, index.htm) as straight edges, the red piece's last: { edges: Float32Array, count, redFrom }. */
export function outlines(symbol) {
  const pieces = [...symbol.querySelectorAll('path')].flatMap((path) => path.getAttribute('d').split(/(?=M)/).filter((d) => d.trim()).map((d) => ({ d, red: /FA5242/i.test(path.getAttribute('fill') || '') })));
  pieces.sort((a, b) => a.red - b.red);
  const all = [];
  let redFrom = -1;
  for (const { d, red } of pieces) {
    if (red && redFrom < 0) redFrom = all.length;
    const pts = [];
    let at = [0, 0];
    const to = (p) => { at = p; const q = pts[pts.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) pts.push(p); };
    for (const [, key, rest] of d.matchAll(/([MLHVCZ])([^MLHVCZ]*)/g)) {
      const n = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
      if (key === 'M' || key === 'L') for (let i = 0; i < n.length; i += 2) to([n[i], n[i + 1]]);
      else if (key === 'H') for (const x of n) to([x, at[1]]);
      else if (key === 'V') for (const y of n) to([at[0], y]);
      else if (key === 'C') for (let i = 0; i < n.length; i += 6) {
        const a = at, b = [n[i], n[i + 1]], c = [n[i + 2], n[i + 3]], e = [n[i + 4], n[i + 5]];
        const steps = Math.hypot(e[0] - a[0], e[1] - a[1]) > 4 ? 8 : 1; // (the corners are rounded by less than a pixel: one cut each)
        for (let k = 1; k <= steps; k++) { const t = k / steps, m = 1 - t; to([0, 1].map((j) => m * m * m * a[j] + 3 * m * m * t * b[j] + 3 * m * t * t * c[j] + t * t * t * e[j])); }
      }
    }
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) all.push([...p, ...q]); });
  }
  const edges = new Float32Array(MAX * 4);
  edges.set(all.slice(0, MAX).flat());
  return { edges, count: all.length, redFrom: redFrom < 0 ? all.length : redFrom };
}

const DEG = Math.PI / 180;
const soft = (v, most) => most * Math.tanh(v / most);
/** How far round a tap has sent it, so long after (degrees). */
function round(since) {
  const { spring: w, damp: z } = ROUND, d = w * Math.sqrt(1 - z * z);
  return since >= ROUND.lasts ? 360 : 360 * (1 - Math.exp(-z * w * since) * (Math.cos(d * since) + z * w / d * Math.sin(d * since)));
}
/** How the logo hangs (degrees: turned, nodding, tilted), so long after it was let go (t), with its swings ([when, how much]) and so much of the drift. */
function hang(t, swings, drift = 1) {
  const out = [0, 0, 0];
  for (const [at, much] of swings) {
    const since = t - at;
    if (since >= SWING.lasts) continue;
    // (Flicked: it is off at once, but not from one frame to the next. Each axis in its own time, or it moves like a hinge.)
    const e = much * Math.min(1, since / 0.12) * Math.exp(-since / SWING.dies) * (1 - (since / SWING.lasts) ** 4), w = 2 * Math.PI / SWING.beat;
    out[0] += SWING.by[0] * e * Math.sin(w * since);
    out[1] += SWING.by[1] * e * Math.sin(w * 0.83 * since);
    out[2] += SWING.by[2] * e * Math.sin(w * 1.21 * since);
  }
  const s = Math.min(1, t / 4), come = drift * s * s * (3 - 2 * s); // (the drift comes in as the first swing dies down)
  DRIFT.by.forEach((by, i) => { out[i] += come * by * Math.sin(2 * Math.PI * t / DRIFT.takes[i]); });
  return out;
}

/**
 * @param {HTMLElement} holder   .home-logo
 * @param {boolean} reduced      reduced motion: the same piece, still
 * @param {Promise} drawn        once the loading screen's logo is drawn (Safari draws that on this thread)
 * @param {object} tilt          how the phone is held (tilt.js)
 * @param {() => boolean} busy   the opening is running: nothing may be built then
 */
export function createLogoCharm({ holder, reduced, drawn, tilt, busy }) {
  const symbol = document.getElementById('i-logo'), canvas = document.createElement('canvas');
  canvas.className = 'home-logo__solid';
  const gl = symbol && canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  canvas.setAttribute('aria-hidden', 'true');
  holder.append(canvas);

  let paint = null, field = null, wide = null, awake = false, seen = true, away = false, sized = false, quick = false, raf = 0, before = 0, moved = -1e9, later = 0;
  let t = 0, swings = [[0, 1]], left = AGAIN.times, scrolled = false;
  let drift = 1;
  let shownFor = -1, lit = 0, glow = GLOW.rest; // (s since it began to appear; what is left of its brightest)
  function glowStep(dt) {
    if (shownFor < 0) return;
    shownFor += dt;
    if (!awake) { const c = Math.min(1, shownFor / GLOW.comes); lit = (GLOW.most - GLOW.rest) * c * c * (3 - 2 * c); } else lit *= Math.exp(-dt / GLOW.goes * 2);
    glow = GLOW.rest * (1 + 0.35 * Math.sin(2 * Math.PI * shownFor / GLOW.breath)) + lit;
  }
  const at = [0, 0], speed = [0, 0]; // (its share of the phone's tilt)
  const swing = (much) => { swings = [...swings.filter(([from]) => t - from < SWING.lasts), [t, much]]; };
  let rounds = []; // (when it was tapped; several taps add up)
  const since = () => t - swings[swings.length - 1][0];
  function pose() { const [a, b, c] = hang(t, swings, drift); return [a + at[0] + rounds.reduce((sum, from) => sum + round(t - from), 0), b + at[1], c]; }
  /** It swings to where the visitor is, a little past it and back. Returns whether it is on its way. */
  function leanTo(dt) {
    const to = tilt.lean ? [soft(tilt.lean[0], LEAN.most[0]), soft(-tilt.lean[1], LEAN.most[1])] : [0, 0];
    drift += ((tilt.lean ? LEAN.calm : 1) - drift) * (1 - Math.exp(-dt * 1.5));
    for (const i of [0, 1]) {
      speed[i] += ((to[i] - at[i]) * LEAN.spring ** 2 - 2 * LEAN.damp * LEAN.spring * speed[i]) * dt;
      at[i] += speed[i] * dt;
    }
    return Math.abs(speed[0]) + Math.abs(speed[1]) > 3;
  }

  async function build() {
    const size = gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS), { edges, count, redFrom } = outlines(symbol);
    if (size < MAX + 8 || count > MAX) return;
    const beside = gl.getExtension('KHR_parallel_shader_compile'), turnOut = program(gl, FIELD_FRAG), metal = program(gl, FRAG);
    // (The browser builds them beside the page where it can; asked before they are done, it holds the page up.)
    gl.flush();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (beside) while (!gl.isContextLost() && !(turnOut.done(beside) && metal.done(beside))) await wait(40); else await wait(300);
    while (busy()) await wait(100);
    const first = turnOut();
    if (!first || !(paint = metal())) return;
    field = target(gl); wide = target(gl);
    for (const [to, px, uReach, uRoom] of [[field, FIELD, REACH, 1], [wide, 192, WIDE, ROOM]]) {
      to.size(px, px); to.into();
      first.use({ 'uEdge[0]': edges, uCount: count, uRedFrom: redFrom, uReach, uRoom });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.deleteProgram(first.program);
    fit();
  }
  function fit() {
    if (!paint || !measure()) return;
    draw(...(awake && !reduced ? pose() : [0, 0, 0]));
    holder.classList.add('is-solid');
    kick();
  }

  function measure() {
    const px = Math.round(canvas.clientWidth * Math.min(3, window.devicePixelRatio || 1));
    if (px && canvas.width !== px) canvas.width = canvas.height = px;
    return (sized = px > 0); // (on its side a phone has no logo there: phone.css)
  }

  function draw(turn, nod, tilt) {
    const [a, b, c] = [turn * DEG, nod * DEG, tilt * DEG], [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    paint.use({
      uField: field.tex, uWide: wide.tex, uGlow: glow, uPx: 2 * ROOM / canvas.width, uTint: 0.30 + TINT.by * Math.sin(2 * Math.PI * t / TINT.takes),
      uX: [ca * cc + sa * sb * sc, cb * sc, ca * sb * sc - sa * cc], uY: [sa * sb * cc - ca * sc, cb * cc, sa * sc + ca * sb * cc], uZ: [sa * cb, -sb, ca * cb],
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const moves = () => paint && sized && shownFor >= 0 && seen && !away && !reduced && !document.hidden && performance.now() - moved >= RESUME;
  function kick() { if (!raf && moves()) { before = 0; raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    if (!moves()) return;
    raf = requestAnimationFrame(tick);
    if ((!awake || since() >= SWING.lasts) && !quick && before && now - before < 1000 / DRIFT_FPS - 4) return;
    const dt = before ? Math.min(0.05, (now - before) / 1000) : 0;
    if (awake) t += dt;
    before = now;
    glowStep(dt);
    if (awake && left > 0 && !scrolled && since() > AGAIN.after) { left--; swing(AGAIN.much); }
    rounds = rounds.filter((from) => t - from < ROUND.lasts);
    quick = leanTo(dt) || rounds.length > 0;
    draw(...(awake ? pose() : [0, 0, 0]));
  }

  // ---- the tap
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'home-logo__tap';
  button.setAttribute('aria-label', 'Tilt your phone to move the head');
  if (!reduced) {
    holder.insertBefore(button, holder.firstChild);
    button.addEventListener('touchstart', () => {}, { passive: true }); // (without one, Safari never shows it pressed)
    button.addEventListener('click', onTap);
  }
  button.disabled = true; // (until the opening is through)
  let asking = false;
  async function onTap() {
    left = 0; // (found: no more reminders)
    rounds.push(t);
    lit = Math.max(lit, GLOW.tap);
    kick();
    tilt.glance();
    if (!tilt.asks || tilt.on || asking) return;
    asking = true;
    // (Asked at once: Safari only allows it within the tap.)
    const may = await tilt.ask();
    asking = false;
    if (may) { rounds.push(t); kick(); } // (again, as the question covered the first)
  }

  window.addEventListener('scroll', () => {
    moved = performance.now();
    if (window.scrollY > 40) scrolled = true;
    clearTimeout(later); later = setTimeout(kick, RESUME + 10);
  }, { passive: true });
  window.addEventListener('resize', fit, { passive: true });
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('portfolio:project-overlay', (e) => { away = !!e.detail?.open; kick(); });
  // (Without its graphics context: the flat logo, until there is one again.)
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); paint = null; holder.classList.remove('is-solid'); });
  canvas.addEventListener('webglcontextrestored', () => { build().catch(() => {}); });
  drawn.then(build).catch((e) => console.warn('The logo stays flat:', e));

  return {
    /** It begins to appear: its glow comes with it. */
    appear() { shownFor = 0; lit = 0; glow = 0; kick(); },
    /** The head is up: the first swing. */
    wake() { awake = true; button.disabled = false; if (!reduced) tilt.start(); kick(); },
    /** Whether any of it is on the screen. */
    show(on) { if (on !== seen) { seen = on; kick(); } },
    /** For the console: by hand (degrees), or how it is. */
    pose(turn = 0, nod = 0, tilt = 0, shine = GLOW.rest) { shownFor = -1; glow = shine; draw(turn, nod, tilt); },
    /** ... or as it hangs so many seconds after the first swing began. */
    at(s) { shownFor = -1; t = s; const h = hang(s, [[0, 1]]); draw(...h); return h; },
    get status() { return { solid: !!paint, awake, seen, moving: !!raf, t, glow: +glow.toFixed(2), at: [...at], tilt: tilt.on, lean: tilt.lean, size: canvas.width }; },
  };
}
