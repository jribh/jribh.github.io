// Phones: the logo above the head, as a small solid piece hanging there, white with polished edges. Once the head has come up it swings as if it had been
// flicked, then drifts, slowly and never twice the same, and the light plays on it: to catch the eye and look like a thing to touch.
//
// It is drawn in a canvas of its own (the page's <img> stays under it, for where this can't be drawn), as a solid: the outlines are
// turned once, on the graphics chip, into a field that says how far each place is from the nearest edge and which way that edge
// faces; a ray for each pixel then finds the front, the chamfer or the side. It hangs in the head's own light: a cool white lamp
// high on the left, red ones low at both sides, and a narrow one that crosses it as it turns, with a little bloom round it, as the
// scene has round the eyes. The letters' fronts are very slightly domed, all together, so a light travels over the logo as over one
// piece; flat, it lit up and went out as a whole.
import { program, target } from './gl.js';

// The piece (the logo's own units: it is 150 wide, a stroke 14).
const SOLID = { half: 7, chamfer: 1.9 };
const DOME = 0.2;              // how far the fronts' normal leans at the logo's edge
const ROOM = 1.5;              // the canvas, in the logo's widths: room to swing in, and for the bloom
const FIELD = 512, REACH = 8;  // the field's size; how far from an edge it knows (logo units)

// The movement (degrees, seconds).
const SWING = { by: [-24, 7, -2.6], beat: 0.64, dies: 0.85, lasts: 2.8 }; // turned about the upright axis, nodding, tilted; a swing there and back
const DRIFT = { by: [7, 4, 0.8], takes: [7, 11, 13] };                    // ... and how long each of the three takes
const AGAIN = { after: 8, times: 2, much: 0.5 };                          // reminders: smaller swings, while nobody has scrolled
const LAMP = { takes: 17, by: 0.16 };                                     // the narrow lamp wanders too, so it never crosses twice alike
const DRIFT_FPS = 30;          // (slow as it is, that is enough; a swing has every frame)
const RESUME = 400;            // ms the page rests before it moves on

const MAX = 180;               // edges, at most
const FIELD_FRAG = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform vec4 uEdge[${MAX}];
uniform float uCount, uRedFrom; // (the red piece's edges come last)
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * 150.0, to = vec2(0.0, 1.0);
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
  o = vec4(0.5 - 0.5 * clamp(s * d / ${REACH.toFixed(1)}, -1.0, 1.0), vec2(n.x, -n.y) * 0.5 + 0.5, red);
}`;

const u = (v) => (v / 75).toFixed(5); // the logo's units as the shader's: 1 is half the logo
const FRAG = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uField;
uniform vec3 uX, uY, uZ;   // the logo's axes, as they hang
uniform float uPx, uLamp;  // a pixel; where the narrow lamp stands
const float HALF = ${u(SOLID.half)}, CUT = ${u(SOLID.chamfer)}, FAR = 7.0;

float hash(float x) { return fract(sin(x * 91.17) * 43758.5453); }
float rows(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, x - i)) - 0.5; }
vec4 field(vec2 p) { return textureLod(uField, p * 0.5 + 0.5, 0.0); }
float away(vec4 f) { return (0.5 - f.r) * 2.0 * ${u(REACH)}; }
float solid(vec3 p) {
  float d = away(field(p.xy)), z = abs(p.z) - HALF;
  return max(max(d, z), (d + z + CUT) * 0.7071);
}

// A red lamp's light: deep where it is weak, hot where it strikes full on (as the head's: iridescence.js, iridHot).
vec3 hot(float e) { float x = 1.0 - exp(-1.6 * e), x2 = x * x; return vec3(1.05, 0.05, 0.035) * x + vec3(0.25, 0.42, 0.24) * x2 * x2; }
// The narrow lamp, mirrored: across the logo, leaning.
float gleam(vec3 r, float wide) { float x = (r.x + 0.42 * r.y - uLamp) / wide; return exp(-x * x); }

vec3 light(vec3 n, vec3 v, vec3 p, float red, float front) {
  vec3 r = reflect(v, n);
  float key = max(dot(n, normalize(vec3(-0.42, 0.72, 0.56))), 0.0);
  float box = smoothstep(0.30, 0.95, dot(r, normalize(vec3(-0.50, 0.78, 0.30))));
  float right = max(dot(r, normalize(vec3(0.86, -0.42, 0.16))), 0.0), left = max(dot(r, normalize(vec3(-0.80, -0.56, 0.16))), 0.0);
  float line = gleam(r, 0.10);
  // The fronts carry the logo: its own warm white, barely softer away from the lamp. The gleam shows by its bloom and along the edges. (As the head's
  // grey and violet metal they were "too grey and metallic" for the user.) The edges are polished: mostly what they mirror. Red only
  // from below and the sides, and hardly any on the fronts: mixed with the white it was a milky pink.
  float lit = smoothstep(0.42, 0.86, key);
  vec3 metal = mix(vec3(0.965, 0.925, 0.925), vec3(1.0, 0.985, 0.98), lit), enamel = mix(vec3(0.80, 0.16, 0.12), vec3(0.98, 0.32, 0.26), lit);
  vec3 c = mix(metal, enamel, red) * mix(0.16 + 0.30 * key, 1.0, front);
  c += mix(vec3(0.82, 0.90, 1.0), vec3(0.9, 0.5, 0.4), red) * box * mix(1.0, 0.06, front);
  c += hot(1.9 * right * right * right + 1.3 * left * left * left) * mix(1.0, 0.04, front);
  c += mix(vec3(1.0, 0.97, 0.94), vec3(1.0, 0.62, 0.42), red) * line * mix(0.9, 0.50, front);
  return c;
}

vec4 look(vec2 s) {
  vec3 from = vec3(0.0, 0.0, FAR), v = normalize(vec3(s, 0.0) - from);
  vec3 a = vec3(dot(from, uX), dot(from, uY), dot(from, uZ)), d = vec3(dot(v, uX), dot(v, uY), dot(v, uZ));
  float t = (HALF - a.z) / d.z, end = (-HALF - a.z) / d.z, near = 1.0;
  vec2 front = (a + d * t).xy;
  for (int i = 0; i < 40; i++) {
    vec3 p = a + d * t;
    float e = solid(p);
    near = min(near, e);
    if (e < 0.0015) {
      vec4 f = field(p.xy);
      float away2 = away(f), z = p.z - HALF;
      vec2 out2 = normalize(f.gb * 2.0 - 1.0);
      float cut = (away2 + z + CUT) * 0.7071, soft = 0.9 * uPx; // (the corners between them as round as a pixel: sharper, they showed as rows of dots)
      float face = smoothstep(-soft, soft, z - max(cut, away2)), side = smoothstep(-soft, soft, away2 - max(cut, z));
      // (Brushed upright, as fine as the screen can show.)
      float streak = 0.6 * rows(p.x * 95.0) + 0.4 * rows(p.x * 41.0 + 0.6 * p.y);
      vec3 flat_ = normalize(vec3(${DOME.toFixed(2)} * p.xy + vec2(0.03 * streak, 0.0), 1.0));
      vec3 n = normalize(mix(mix(normalize(vec3(out2, 1.0)), vec3(out2, 0.0), side), flat_, face));
      n -= d * max(dot(n, d) + 0.04, 0.0); // (an edge that just turns away from us is seen side on, not from behind: dots too)
      vec3 c = light(normalize(n.x * uX + n.y * uY + n.z * uZ), v, p, f.a, face);
      c *= 1.0 + 0.025 * streak * face;
      return vec4(c, 1.0);
    }
    t += max(e, 0.002);
    if (t > end) break;
  }
  // Beside it, the bloom of the narrow lamp where it lies on the nearest of the metal (added to what is behind: no alpha).
  vec3 n = normalize(vec3(${DOME.toFixed(2)} * front, 1.0));
  float glow = gleam(reflect(v, normalize(n.x * uX + n.y * uY + n.z * uZ)), 0.13) * exp(-max(near, 0.0) * 26.0) * (1.0 - smoothstep(0.07, ${u(REACH)}, near));
  return vec4(vec3(1.0, 0.58, 0.44) * 0.42 * glow, 0.0);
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
/** How the logo hangs (degrees: turned, nodding, tilted), so long after it was let go (t) and so long after its last swing began (since). */
function hang(t, since, much) {
  const out = [0, 0, 0];
  if (since < SWING.lasts) {
    // (Flicked: it is off at once, but not from one frame to the next. Each axis in its own time, or it moves like a hinge.)
    const e = much * Math.min(1, since / 0.12) * Math.exp(-since / SWING.dies) * (1 - Math.max(0, since / SWING.lasts) ** 4), w = 2 * Math.PI / SWING.beat;
    out[0] += SWING.by[0] * e * Math.sin(w * since);
    out[1] += SWING.by[1] * e * Math.sin(w * 0.83 * since + 0.5);
    out[2] += SWING.by[2] * e * Math.sin(w * 1.21 * since);
  }
  const s = Math.min(1, t / 4), come = s * s * (3 - 2 * s); // (the drift comes in as the first swing dies down)
  DRIFT.by.forEach((by, i) => { out[i] += come * by * Math.sin(2 * Math.PI * t / DRIFT.takes[i]); });
  return out;
}

/**
 * @param {HTMLElement} holder   .home-logo
 * @param {boolean} reduced      reduced motion: the same piece, still
 * @param {Promise} drawn        once the loading screen's logo is drawn (Safari draws that on this thread)
 * @param {() => boolean} busy   the opening is running: nothing may be built then
 */
export function createLogoCharm({ holder, reduced, drawn, busy }) {
  const symbol = document.getElementById('i-logo'), canvas = document.createElement('canvas');
  canvas.className = 'home-logo__solid';
  const gl = symbol && canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  holder.append(canvas);

  let paint = null, field = null, awake = false, seen = true, away = false, sized = false, raf = 0, before = 0, moved = -1e9, later = 0;
  let t = 0, swung = 0, much = 1, left = AGAIN.times, scrolled = false;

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
    field = target(gl);
    field.size(FIELD, FIELD);
    field.into();
    first.use({ 'uEdge[0]': edges, uCount: count, uRedFrom: redFrom });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteProgram(first.program);
    fit();
  }
  function fit() {
    if (!paint || !measure()) return;
    draw(...(awake && !reduced ? hang(t, t - swung, much) : [0, 0, 0]));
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
      uField: field.tex, uPx: 2 * ROOM / canvas.width, uLamp: 0.30 + LAMP.by * Math.sin(2 * Math.PI * t / LAMP.takes),
      uX: [ca * cc + sa * sb * sc, cb * sc, ca * sb * sc - sa * cc], uY: [sa * sb * cc - ca * sc, cb * cc, sa * sc + ca * sb * cc], uZ: [sa * cb, -sb, ca * cb],
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const moves = () => paint && sized && awake && seen && !away && !reduced && !document.hidden && performance.now() - moved >= RESUME;
  function kick() { if (!raf && moves()) { before = 0; raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    if (!moves()) return;
    raf = requestAnimationFrame(tick);
    if (t - swung >= SWING.lasts && before && now - before < 1000 / DRIFT_FPS - 4) return;
    t += before ? Math.min(0.05, (now - before) / 1000) : 0;
    before = now;
    if (left > 0 && !scrolled && t - swung > AGAIN.after) { left--; swung = t; much = AGAIN.much; }
    draw(...hang(t, t - swung, much));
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
    /** The head is up: the first swing. */
    wake() { awake = true; kick(); },
    /** Whether any of it is on the screen. */
    show(on) { if (on !== seen) { seen = on; kick(); } },
    /** For the console: by hand (degrees), or how it is. */
    pose(turn = 0, nod = 0, tilt = 0) { awake = false; draw(turn, nod, tilt); },
    /** ... or as it hangs so many seconds after the first swing began. */
    at(s) { awake = false; t = s; draw(...hang(s, s, 1)); return hang(s, s, 1); },
    get status() { return { solid: !!paint, awake, seen, moving: !!raf, t, size: canvas.width }; },
  };
}
