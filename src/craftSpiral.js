// "What I craft" (section 4): its words wound round the head on a spring.
//
// The text runs round a helix about the head, as flat letters set on the side of the cylinder: a ribbon of type,
// in a pale, whitish red. The helix is a spring pulled out at both ends: round the middle its turns are evenly
// apart, and towards the ends they open out sharply, trailing off past the top and bottom of the screen. The
// scroll winds the words along it: scrolling down runs them up the spring (leftward across the front, as a ticker
// runs), scrolling up runs them back, and when the page is still they barely drift.
//
// As the section arrives the spring fills from its bottom end, letter by letter up its length; on the way to
// contact it is drawn up by its top and leaves through the top of the screen, emptying from the bottom. Its two
// ends ride on springs, the top quicker than the bottom, so it stretches as it moves and settles with a little
// give; the reveal's edge is sprung too, and each letter grows in with a slight overshoot.
//
// It's drawn in a pass of its own after the glass (as section 2's words are, sceneText.js), so the reeds never
// touch it. What covers it is decided per pixel against the scene's depth: the head and hair hide what turns
// behind them. The far side of the spring is seen from behind: mirrored, deeper and see-through.
//
// The letters are Anton's outlines (craftGlyphs.js), drawn once into a small signed-distance atlas (under the
// loading screen: prewarm): one instanced quad per letter, two draw calls (the far side, then the near side).
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { ANTON, ANTON_KERN } from './craftGlyphs.js';
import { BOTTOM_BLUR } from './effects/OverlayEffects.js';

const WORDS = ['MOBILE-FIRST', 'DESIGN SYSTEMS', 'DASHBOARDS', 'LANDING PAGES', 'BRANDS'];
const SEPARATOR = '+';
// The text is about two turns long, so repeating it as it is stacks the same words two rows apart. Its repeats take
// these orders in turn (indices into WORDS), chosen for the sizes below so that rows one and two turns apart
// hardly ever show the same phrase, and no phrase follows itself where one repeat runs into the next.
const ORDERS = [[0, 1, 2, 3, 4], [3, 0, 1, 4, 2]];

// Sizes in world units (the camera sees 32 units of height on desktop; the face is about 10 across, its front
// at z ≈ 9.5, the chin at y ≈ 10, the eyes at y ≈ 20, the top of the hair at y ≈ 30).
const P = {
  cap: 4.5,           // cap height
  tracking: 0.02,     // extra space between letters, × cap
  radius: 12.8,       // the cylinder the letters stand on
  pitch: 7.8,         // rise per turn round the middle: a gap of about three-quarters of a cap between rows
  coils: 3.5,         // turns, end to end
  pull: 3,            // at the very ends the pitch is (1 + pull) × the middle's ...
  pullPow: 2,         // ... opening out from the middle (higher: more suddenly, nearer the ends)
  centerY: 16.5,      // the spring's middle
  phase: 6.043,       // where round the axis it starts: puts a row across the nose and mouth, clear of the eyes
  axisZ: 0.6,         // its axis, front to back (the head's is about 0..2)
  tilt: 0.2,          // forward tilt: its front dips, its back rises behind the head (radians)
  roll: -0.06,        // and a little to one side
  follow: 0.55,       // how much of the head's own turn it takes
  drift: 0.025,       // how fast the words run along it on their own, rad/s round the axis: barely
  wrap: 3.5,          // how far a screen of scroll winds them along it, radians round the axis
  edge: 5,            // world units of text over which letters grow in at the reveal's edge
};

// Display colours (drawn after the grade, before the grain).
const COLORS = {
  front: 0xffdad2, back: 0xe8a69e,        // near side: almost white, warmed with the scene's red; far side deeper
  accent: 0xff6b5a, accentBack: 0xe0645a, // the + between the words
};
const BACK_OPACITY = 0.38; // the far side, seen through the spring

const TAU = Math.PI * 2;
const CALM_BLUR_PX = 9; // CSS px of blur at full calm (OverlayEffects.js CALM.levels: about 10)
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
// 0 → 1 with a small overshoot past 1 before settling (an ease-out-back).
const growIn = (t) => { if (t <= 0) return 0; if (t >= 1) return 1; const c = 1.4, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

// ---------------- Glyph atlas (signed distance) ----------------

const ATLAS_CAP = 128, ATLAS_PAD = 14, ATLAS_W = 1024; // px cap height, px of distance round each glyph

/** A glyph's outline commands (three.js typeface: y up) and their bounds. */
function glyphOutline(g) {
  const t = (g && g.o ? g.o : '').trim().split(/\s+/);
  const cmds = [];
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (let i = 0; i < t.length;) {
    const c = t[i++];
    const n = c === 'm' || c === 'l' ? 2 : c === 'q' ? 4 : c === 'b' ? 6 : 0;
    if (!n) continue;
    const v = t.slice(i, i + n).map(Number);
    i += n;
    for (let k = 0; k < n; k += 2) {
      xMin = Math.min(xMin, v[k]); xMax = Math.max(xMax, v[k]);
      yMin = Math.min(yMin, v[k + 1]); yMax = Math.max(yMax, v[k + 1]);
    }
    cmds.push([c, v]);
  }
  return { cmds, xMin, xMax, yMin, yMax };
}

// Exact Euclidean distance transform, one dimension at a time (Felzenszwalb & Huttenlocher), on squared distances.
const INF = 1e20;
function edt1d(grid, offset, stride, length, f, v, z) {
  v[0] = 0; z[0] = -INF; z[1] = INF; f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do { const r = v[k]; s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k], qr = q - r;
    grid[offset + q * stride] = f[r] + qr * qr;
  }
}
function edt(grid, w, h, f, v, z) {
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}

/** The letters the text uses, drawn into a canvas and turned into a distance field: 0.5 on the outline, more inside. */
function buildAtlas(chars) {
  const s = ATLAS_CAP / 1000, pad = ATLAS_PAD;
  const cells = [];
  let x = 0, y = 0, rowH = 0;
  for (const ch of chars) {
    const g = ANTON.glyphs[ch];
    const o = glyphOutline(g);
    if (!o.cmds.length) continue;
    const w = Math.ceil((o.xMax - o.xMin) * s) + 2 * pad, h = Math.ceil((o.yMax - o.yMin) * s) + 2 * pad;
    if (x + w > ATLAS_W) { x = 0; y += rowH; rowH = 0; }
    cells.push({ ch, g, o, x, y, w, h });
    x += w; rowH = Math.max(rowH, h);
  }
  let H = 1;
  while (H < y + rowH) H *= 2; // a power of two, for mipmaps on WebGL 1
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  for (const c of cells) {
    const ox = c.x + pad - c.o.xMin * s, oy = c.y + c.h - pad + c.o.yMin * s;
    const X = (v) => ox + v * s, Y = (v) => oy - v * s;
    const p = new Path2D();
    for (const [k, v] of c.o.cmds) {
      if (k === 'm') p.moveTo(X(v[0]), Y(v[1]));
      else if (k === 'l') p.lineTo(X(v[0]), Y(v[1]));
      else if (k === 'q') p.quadraticCurveTo(X(v[2]), Y(v[3]), X(v[0]), Y(v[1])); // end point, then control
      else p.bezierCurveTo(X(v[2]), Y(v[3]), X(v[4]), Y(v[5]), X(v[0]), Y(v[1]));
    }
    ctx.fill(p);
  }
  const img = ctx.getImageData(0, 0, ATLAS_W, H).data;
  const n = ATLAS_W * H;
  const outer = new Float64Array(n), inner = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = img[i * 4 + 3] / 255;
    if (a >= 0.999) { outer[i] = 0; inner[i] = INF; }
    else if (a <= 0.001) { outer[i] = INF; inner[i] = 0; }
    else { const d = 0.5 - a; outer[i] = d > 0 ? d * d : 0; inner[i] = d < 0 ? d * d : 0; }
  }
  const size = Math.max(ATLAS_W, H);
  const f = new Float64Array(size), v = new Uint16Array(size), z = new Float64Array(size + 1);
  edt(outer, ATLAS_W, H, f, v, z);
  edt(inner, ATLAS_W, H, f, v, z);
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const d = Math.sqrt(outer[i]) - Math.sqrt(inner[i]); // px, + outside
    const val = Math.max(0, Math.min(255, Math.round(255 * (0.5 - d / (2 * pad)))));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = val;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, ATLAS_W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  // Each glyph's quad, about the letter's middle (half its advance, half the cap height), in world units, and
  // where it is in the atlas (row 0 of the data is the canvas's top: v grows downward).
  const k = P.cap / 1000;
  const glyphs = new Map();
  for (const c of cells) {
    const left = c.o.xMin - pad / s, bottom = c.o.yMin - pad / s;
    const right = left + c.w / s, top = bottom + c.h / s;
    const ha = c.g.ha;
    glyphs.set(c.ch, {
      box: [(left - ha / 2) * k, (bottom - 500) * k, (right - ha / 2) * k, (top - 500) * k],
      uv: [c.x / ATLAS_W, (c.y + c.h) / H, (c.x + c.w) / ATLAS_W, c.y / H],
    });
  }
  return { tex, glyphs };
}

/** One run of the text, its phrases in the given order: each letter's middle along it (world units) and the run's
 * length. */
function textRun(order = ORDERS[0]) {
  const words = order.map((i) => WORDS[i]);
  const cap = P.cap, s = Array.from(words.join(` ${SEPARATOR} `) + ` ${SEPARATOR} `);
  const letters = [];
  let x = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const g = ANTON.glyphs[ch];
    if (!g) continue;
    const ha = (g.ha * cap) / 1000;
    if (ch !== ' ') letters.push({ ch, t: x + ha / 2, accent: ch === SEPARATOR });
    x += ha + P.tracking * cap + ((ANTON_KERN[ch + (s[i + 1] || s[0])] || 0) * cap) / 1000;
  }
  return { letters, length: x };
}

// ---------------- The spring ----------------
//
// Angle a round the axis from 0 (bottom end) to A (top end); at a = 0 the spring is at the front. Its height
// rises by pitch per turn round the middle and by up to (1 + pull) × that at the ends.
const A = TAU * P.coils;
const K0 = P.pitch / TAU;
function springY(a) {
  const c = (2 * a) / A - 1, ac = Math.abs(c), m = P.pullPow;
  return (A / 2) * K0 * (c + (P.pull * Math.sign(c) * Math.pow(ac, m + 1)) / (m + 1));
}
function springDY(a) {
  const c = Math.abs((2 * a) / A - 1);
  return K0 * (1 + P.pull * Math.pow(c, P.pullPow));
}
/** The angle at height y (inverse of springY, which only rises). */
function springA(y) {
  if (y <= springY(0)) return 0;
  if (y >= springY(A)) return A;
  let lo = 0, hi = A;
  for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (springY(mid) < y) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// ---------------- Shaders ----------------

const vert = /* glsl */`
  attribute vec4 aBox;    // the glyph's quad: x0, y0, x1, y1 about the letter's middle
  attribute vec4 aUv;     // its place in the atlas: u0, v (bottom), u1, v (top)
  attribute float aAccent;
  varying vec2 vUv;
  varying vec2 vScreen;
  varying float vDist;
  varying float vFacing;
  varying float vAccent;
  void main() {
    vec2 k = position.xy + 0.5;
    vec4 p = vec4(mix(aBox.xy, aBox.zw, k), 0.0, 1.0);
    vUv = mix(aUv.xy, aUv.zw, k);
    vec3 n = vec3(0.0, 0.0, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    vec4 v = viewMatrix * modelMatrix * p;
    vDist = -v.z;
    vec3 nv = mat3(viewMatrix) * mat3(modelMatrix) * n;
    vFacing = abs(nv.z) / max(length(nv), 1e-6);
    vAccent = aAccent;
    gl_Position = projectionMatrix * v;
    vScreen = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
  }
`;
const frag = /* glsl */`
  #include <packing>
  uniform sampler2D tAtlas;
  uniform sampler2D tDepth;      // the scene's depth (RGBADepthPacking)
  uniform vec2 uDepthTexel;
  uniform float uHasDepth, uNear, uFar;
  uniform float uBottomH;        // the scene's bottom blur band (OverlayEffects.js BOTTOM_BLUR)
  uniform vec3 uColor, uAccent;
  uniform float uOpacity;
  uniform float uCalm, uBlurPx;  // the scene's focus pull behind copy (sceneCalm.js), and its blur in device px
  varying vec2 vUv;
  varying vec2 vScreen;
  varying float vDist;
  varying float vFacing;
  varying float vAccent;
  float coveredAt(vec2 p) {
    float d = -orthographicDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, p)), uNear, uFar);
    return step(d, vDist - 0.35);
  }
  // 1 where the head or its hair is in front of the letter. Nine lookups, so a strand's edge is soft, wider in the
  // blurred band at the bottom of the screen.
  float covered(float b) {
    if (uHasDepth < 0.5) return 0.0;
    vec2 o = uDepthTexel * mix(0.6, 9.0, b);
    float c = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += coveredAt(vScreen + vec2(float(i), float(j)) * o);
    return c / 9.0;
  }
  void main() {
    float sd = texture2D(tAtlas, vUv).r;
    float w = max(fwidth(sd), 1e-4);
    // Sharp, but softened through the bottom band as the scene there is.
    float b = pow(1.0 - smoothstep(0.0, uBottomH, vScreen.y), 1.35);
    float soft = min(0.5, w * (0.7 + 7.0 * b + uBlurPx * uCalm));
    float a = smoothstep(0.5 - soft, 0.5 + soft, sd);
    if (a < 0.004) discard;
    a *= 1.0 - covered(b);
    if (a < 0.004) discard;
    vec3 col = mix(uColor, uAccent, vAccent);
    // Turned edge-on, a letter dims a little.
    col *= mix(0.8, 1.0, smoothstep(0.05, 0.6, vFacing));
    // Stepped back with the scene behind Work's copy.
    col *= 1.0 - 0.3 * uCalm;
    gl_FragColor = vec4(col, a * uOpacity);
  }
`;

// ---------------- The spiral ----------------

/**
 * @param {object} o
 * @param {THREE.OrthographicCamera} o.camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {THREE.Object3D} o.sceneRoot             the 3D scene (the spiral follows its transform)
 * @param {() => (THREE.Bone|null)} o.getHeadBone   the bone the head turns on (main.js: Chin)
 * @param {() => (THREE.WebGLRenderTarget|null)} o.getDepthTarget  the scene's depth (main.js)
 */
export function createCraftSpiral({ camera, renderer, sceneRoot, getHeadBone, getDepthTarget }) {
  const spiralScene = new THREE.Scene();
  const pass = new RenderPass(spiralScene, camera);
  pass.clear = false;
  pass.enabled = false;

  // base: the scene's own transform; root: at the head's pivot, with part of its turn; column: the spring's middle
  // and tilt. The letters' matrices are written in the column's space.
  const base = new THREE.Group();
  base.matrixAutoUpdate = false;
  const root = new THREE.Group();
  const column = new THREE.Group();
  const spin = new THREE.Group();
  spiralScene.add(base);
  base.add(root);
  root.add(column);
  column.add(spin);

  // The text, repeated to cover the spring (in the ORDERS in turn); it wraps round from its top end to its bottom.
  const R = P.radius;
  const len0 = textRun().length;
  const copies = Math.max(1, Math.ceil((A * R) / len0));
  const runs = Array.from({ length: copies }, (_, c) => textRun(ORDERS[c % ORDERS.length]));
  const S = runs.reduce((sum, r) => sum + r.length, 0);
  const N = runs.reduce((sum, r) => sum + r.letters.length, 0);
  const T = new Float32Array(N);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const aBox = new Float32Array(N * 4), aUv = new Float32Array(N * 4), aAccent = new Float32Array(N);
  geo.setAttribute('aBox', new THREE.InstancedBufferAttribute(aBox, 4));
  geo.setAttribute('aUv', new THREE.InstancedBufferAttribute(aUv, 4));
  geo.setAttribute('aAccent', new THREE.InstancedBufferAttribute(aAccent, 1));

  const shared = {
    tAtlas: { value: null },
    tDepth: { value: null }, uDepthTexel: { value: new THREE.Vector2(1, 1) }, uHasDepth: { value: 0 },
    uNear: { value: camera.near }, uFar: { value: camera.far },
    uBottomH: { value: BOTTOM_BLUR.height },
    uCalm: { value: 0 }, uBlurPx: { value: 10 },
  };
  const material = (side, color, accent, opacity) => new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag,
    uniforms: {
      ...shared, uOpacity: { value: opacity },
      uColor: { value: new THREE.Color(color) }, uAccent: { value: new THREE.Color(accent) },
    },
    side, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    extensions: { derivatives: true },
  });
  // The far side first (seen from behind), then the near side over it. One set of matrices for both.
  const back = new THREE.InstancedMesh(geo, material(THREE.BackSide, COLORS.back, COLORS.accentBack, BACK_OPACITY), N);
  const front = new THREE.InstancedMesh(geo, material(THREE.FrontSide, COLORS.front, COLORS.accent, 1), N);
  front.instanceMatrix = back.instanceMatrix;
  back.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  back.renderOrder = 0; front.renderOrder = 1;
  for (const m of [back, front]) { m.frustumCulled = false; spin.add(m); }
  const mats = back.instanceMatrix.array;
  mats.fill(0);

  let built = false;
  function build() {
    if (built) return;
    built = true;
    const atlas = buildAtlas([...new Set(runs[0].letters.map((l) => l.ch))]);
    shared.tAtlas.value = atlas.tex;
    for (let c = 0, i = 0, start = 0; c < copies; start += runs[c].length, c++) {
      for (const l of runs[c].letters) {
        const g = atlas.glyphs.get(l.ch);
        T[i] = start + l.t;
        if (g) { aBox.set(g.box, i * 4); aUv.set(g.uv, i * 4); }
        aAccent[i] = l.accent ? 1 : 0;
        i++;
      }
    }
    geo.attributes.aBox.needsUpdate = geo.attributes.aUv.needsUpdate = geo.attributes.aAccent.needsUpdate = true;
  }

  // The head's turn, as a rotation of the world (its bone's world rotation against the same bone at rest),
  // followed with a little lag, so the spring rides with the head rather than being bolted to it.
  const restLocal = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const qWorld = new THREE.Quaternion(), qRest = new THREE.Quaternion(), qDelta = new THREE.Quaternion();
  const qFollow = new THREE.Quaternion(), ident = new THREE.Quaternion();
  const pivot = new THREE.Vector3();

  // Sprung state: the reveal's leading edge (0..1 up the part of the spring on screen), its trailing edge, the
  // lift of the spring's two ends (world units), and how far the scroll has wound the words along it (radians).
  const springs = { head: { x: 0, v: 0 }, tail: { x: 0, v: 0 }, top: { x: 0, v: 0 }, bottom: { x: 0, v: 0 }, wrap: { x: 0, v: 0 } };
  const TUNE = {
    head: [TAU * 1.1, 0.62], tail: [TAU * 1.1, 0.62], top: [TAU * 1.25, 0.5], bottom: [TAU * 0.75, 0.42],
    wrap: [TAU * 1.5, 0.72], // close behind the scroll, with a little follow-through
  };
  function step(s, target, dt, [w, zeta]) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) { s.v += (w * w * (target - s.x) - 2 * zeta * w * s.v) * h; s.x += s.v * h; }
  }
  let drift = 0;

  /**
   * Per frame, before the scene's depth is drawn.
   * @param {object} s
   * @param {number} s.dt           seconds
   * @param {number} s.u            screens past where the section rests (its middle at the screen's middle)
   * @param {number} s.perScreen    world units the page moves per screen of scroll
   * @param {boolean} [s.still]     reduced motion: no winding, no spring
   * @param {boolean} [s.hidden]    (a project is open over the page)
   */
  function update({ dt, u, perScreen, still = false, hidden = false }) {
    // Targets, from the scroll. The reveal climbs the spring from when the section's top is about a third of the
    // way down the screen (Work's last images leaving the top) until it rests, and empties it from the bottom as it
    // leaves; the spring rises a little into place, and then is drawn up and away, a little faster than the page
    // (it's nearer than the page). The words wind along it with the scroll.
    const headT = clamp01((u + 0.36) / 0.38);
    const tailT = clamp01((u - 0.12) / 0.8);
    const t = Math.max(0, u - 0.05), ease = 0.25;
    const liftT = perScreen * (-0.15 * (1 - smooth(-0.36, 0.02, u)) + 1.2 * (t < ease ? (t * t) / (2 * ease) : t - ease / 2));
    const wrapT = still ? 0 : P.wrap * u;
    const far = u < -1.15 || u > 1.35;
    if (still || far) {
      springs.head.x = headT; springs.tail.x = tailT; springs.top.x = springs.bottom.x = liftT; springs.wrap.x = wrapT;
      for (const k in springs) springs[k].v = 0;
    } else {
      for (const [k, target] of [['head', headT], ['tail', tailT], ['top', liftT], ['bottom', liftT], ['wrap', wrapT]]) {
        step(springs[k], target, dt, TUNE[k]);
      }
    }
    const head = still ? 1 : springs.head.x, tail = springs.tail.x;
    const visible = !hidden && u > -1.1 && u < 1.3 && head > 0.001 && tail < 0.999;
    pass.enabled = visible;
    if (!visible) return;
    build();

    const depth = getDepthTarget();
    shared.tDepth.value = depth ? depth.texture : null;
    shared.uHasDepth.value = depth ? 1 : 0;
    if (depth) shared.uDepthTexel.value.set(1 / Math.max(1, depth.width), 1 / Math.max(1, depth.height));
    shared.uNear.value = camera.near;
    shared.uFar.value = camera.far;

    // Where it is: the scene's transform, the head's pivot and part of its turn.
    base.matrix.copy(sceneRoot.matrixWorld);
    base.matrixWorldNeedsUpdate = true;
    const bone = getHeadBone();
    if (bone && bone.parent) {
      bone.getWorldPosition(pivot);
      sceneRoot.worldToLocal(pivot);
      bone.getWorldQuaternion(qWorld);
      bone.parent.getWorldQuaternion(qRest).multiply(restLocal);
      qDelta.copy(qWorld).multiply(qRest.invert());
      qFollow.slerp(qDelta, 1 - Math.exp(-dt / 0.18));
      root.position.copy(pivot);
      root.quaternion.copy(ident).slerp(qFollow, still ? 0 : P.follow);
    }
    column.position.set(0, P.centerY - root.position.y, P.axisZ - root.position.z);
    column.rotation.set(P.tilt, 0, P.roll);
    spin.rotation.y = P.phase;

    // Where the words are along it: wound by the scroll, plus the barest drift of their own.
    if (!still) drift = (drift + P.drift * dt) % TAU;
    let offset = ((drift + springs.wrap.x) * R) % S;
    if (offset < 0) offset += S;

    // The reveal's edges, from the share of the spring on screen to angles along it.
    const zoom = camera.zoom || 1;
    const mid = camera.position.y + (camera.top + camera.bottom) / 2, half = (camera.top - camera.bottom) / (2 * zoom);
    const lift0 = (springs.top.x + springs.bottom.x) / 2;
    const reach = R * Math.sin(Math.abs(P.tilt)) + P.cap;
    const aLo = springA(mid - half - P.centerY - lift0 - reach), aHi = springA(mid + half - P.centerY - lift0 + reach);
    const margin = P.edge / R;
    const aHead = aLo - margin + (aHi - aLo + 2 * margin) * head;
    const aTail = aLo - margin + (aHi - aLo + 2 * margin) * tail;
    const liftB = springs.bottom.x, stretch = springs.top.x - springs.bottom.x;

    for (let i = 0; i < N; i++) {
      let s = (offset - T[i]) % S;
      if (s < 0) s += S;
      const a = s / R, o = i * 16;
      let e = 0;
      if (a <= A) {
        e = growIn(clamp01(((aHead - a) * R) / P.edge)) * growIn(clamp01(((a - aTail) * R) / P.edge))
          * smooth(0, 3, a * R) * smooth(0, 3, (A - a) * R);
      }
      if (e < 1e-3) { if (mats[o + 15] !== 0) for (let k = 0; k < 16; k++) mats[o + k] = 0; continue; }
      const sa = Math.sin(a), ca = Math.cos(a), c01 = a / A;
      const y = springY(a) + liftB + stretch * c01;
      const dy = springDY(a) + stretch / A;
      // Reading direction (the tangent, back along a), the outward normal, and up = normal × reading direction.
      const il = 1 / Math.hypot(R, dy);
      const tx = R * ca * il, ty = -dy * il, tz = R * sa * il;
      const nx = -sa, nz = ca;
      const ux = -ca * ty, uy = ca * tx + sa * tz, uz = -sa * ty;
      mats[o] = tx * e; mats[o + 1] = ty * e; mats[o + 2] = tz * e; mats[o + 3] = 0;
      mats[o + 4] = ux * e; mats[o + 5] = uy * e; mats[o + 6] = uz * e; mats[o + 7] = 0;
      mats[o + 8] = nx * e; mats[o + 9] = 0; mats[o + 10] = nz * e; mats[o + 11] = 0;
      mats[o + 12] = -R * sa; mats[o + 13] = y; mats[o + 14] = R * ca; mats[o + 15] = 1;
    }
    back.instanceMatrix.needsUpdate = true;
  }

  /** The scene's focus pull (0..1, sceneCalm.js): the letters soften and step back with it. */
  function setCalm(c) {
    shared.uCalm.value = c;
    shared.uBlurPx.value = CALM_BLUR_PX * Math.min(2, renderer.getPixelRatio());
  }

  /** Draws the atlas and compiles the shaders ahead of the section (main.js, under the loading screen). */
  function prewarm() {
    try { build(); renderer.compile(spiralScene, camera); } catch {}
  }

  return { pass, update, prewarm, setCalm };
}
