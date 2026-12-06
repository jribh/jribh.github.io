// "What I craft" (section 4): its words as huge lines of type behind the head, a poster wall.
//
// Rows of white capitals, tilted a little, fill the screen behind the head: a few huge rows, some filled and some
// outlined, between bands of small type. As the page scrolls the rows slide along their length, each the other
// way from the rows beside it, and the whole wall drifts up a little slower than the page. On their own they keep
// still. They come with the section's grey (main.js, updateCraftWash): the wall shows where that grey is, so it
// rises from the bottom of the screen as the section arrives and gives way the same way on to contact.
//
// It's drawn in a pass of its own after the glass (as section 2's words are, sceneText.js), so the reeds never
// touch it (main.js also fades the glass out while it's there), and against the scene's depth, so the head, its
// hair and the shoulders stand in front of it. The letters are Anton's outlines (craftGlyphs.js), drawn once into
// a signed-distance atlas (under the loading screen: prewarm), which gives both the filled and the outlined rows
// from one texture: one instanced quad per letter, one draw call. Each letter's place along its row is worked out
// in the vertex shader from the scroll, so a frame only sets a few uniforms.
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { ANTON, ANTON_KERN } from './craftGlyphs.js';
import { BOTTOM_BLUR } from './effects/OverlayEffects.js';

const WORDS = ['MOBILE-FIRST', 'DESIGN SYSTEMS', 'DASHBOARDS', 'LANDING PAGES', 'BRANDS'];

// The rows, top to bottom, in world units (the camera sees 32 units of height on desktop, 48 on phones). cap: cap
// height; kind: filled or outlined; alpha: opacity; words: which phrases, repeated in this order; slide: how far
// the row runs along its length per screen of scroll, × the slide below (rows beside each other run opposite ways);
// tint: 0 white, 1 the coral accent, 2 a soft violet (the head's own blue-violet, lighter).
const ROWS = [
  { cap: 2.1, kind: 'fill', alpha: 0.42, tint: 2, words: [0, 1, 2, 3, 4], slide: 1.35 },
  { cap: 9.6, kind: 'line', alpha: 0.85, tint: 1, words: [3, 4], slide: -0.8 },
  { cap: 2.1, kind: 'fill', alpha: 0.42, tint: 2, words: [2, 4, 0, 3, 1], slide: 1.35 },
  { cap: 9.6, kind: 'fill', alpha: 0.96, tint: 0, words: [1], slide: -0.8 },
  { cap: 2.1, kind: 'fill', alpha: 0.42, tint: 2, words: [3, 1, 4, 2, 0], slide: 1.35 },
  { cap: 5.4, kind: 'line', alpha: 0.75, tint: 1, words: [0, 2], slide: -1.05 },
  { cap: 2.1, kind: 'fill', alpha: 0.42, tint: 2, words: [4, 0, 2, 1, 3], slide: 1.35 },
  { cap: 9.6, kind: 'fill', alpha: 0.96, tint: 0, words: [2], slide: -0.8 },
  { cap: 2.1, kind: 'fill', alpha: 0.42, tint: 2, words: [1, 3, 0, 4, 2], slide: 1.35 },
  { cap: 9.6, kind: 'line', alpha: 0.85, tint: 1, words: [4, 0], slide: -0.8 },
];
const P = {
  tilt: 0.19,         // radians: the rows rise to the right
  gap: 0.2,           // space between rows, × the larger cap of the two
  wordGap: 0.62,      // space between phrases, × cap
  tracking: 0.01,     // extra space between letters, × cap
  stroke: 0.0075,     // the outlined rows' line, half its width, × cap
  slide: 9,           // world units a row runs per screen of scroll (× its slide)
  lift: 0.45,         // how much of the page's own movement the wall takes as it scrolls (it's further back)
  z: -40,             // world depth: behind the head (its front at z ≈ 10), in front of the background (−80)
  minRun: 96,         // world units of text per row before it repeats (more if the screen needs it, tilted) ...
  minSpan: 64,        // ... and of rows top to bottom
};
const MAX_CAP = Math.max(...ROWS.map((r) => r.cap));
const COLOR = 0xffffff, ACCENT = 0xFA5242, ACCENT2 = 0xB4AEFF; // white, --primary-main, violet
const INK = 0x1C1D22, INK_ACCENT = 0xE2412F, INK_ACCENT2 = 0x4A4870; // light mode's (setInk)
const CALM_BLUR_PX = 9; // CSS px of blur at full calm (OverlayEffects.js CALM.levels: about 10)

// ---------------- Glyph atlas (signed distance) ----------------

const ATLAS_CAP = 192, ATLAS_PAD = 16, ATLAS_W = 2048; // px cap height, px of distance round each glyph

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

/** The letters the text uses, drawn into a canvas and turned into a distance field: 0.5 on the outline, more
 * inside. Each glyph's quad comes back in cap units, about the letter's middle. */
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
  // Row 0 of the data is the canvas's top: v grows downward.
  const glyphs = new Map();
  for (const c of cells) {
    const left = c.o.xMin - pad / s, bottom = c.o.yMin - pad / s;
    const right = left + c.w / s, top = bottom + c.h / s;
    const ha = c.g.ha;
    glyphs.set(c.ch, {
      box: [(left - ha / 2) / 1000, (bottom - 500) / 1000, (right - ha / 2) / 1000, (top - 500) / 1000],
      uv: [c.x / ATLAS_W, (c.y + c.h) / H, (c.x + c.w) / ATLAS_W, c.y / H],
    });
  }
  return { tex, glyphs };
}

/** A row's text: its phrases in order, repeated until it's at least minRun long. Each letter's middle along it
 * (world units, from its start) and the repeat's length. */
function rowRun(row, minRun) {
  const cap = row.cap;
  const one = [];
  let x = 0;
  for (const wi of row.words) {
    const s = Array.from(WORDS[wi]);
    for (let i = 0; i < s.length; i++) {
      const ch = s[i], g = ANTON.glyphs[ch];
      if (!g) continue;
      const ha = (g.ha * cap) / 1000;
      if (ch !== ' ') one.push({ ch, t: x + ha / 2 });
      x += ha + P.tracking * cap + ((ANTON_KERN[ch + (s[i + 1] || '')] || 0) * cap) / 1000;
    }
    x += P.wordGap * cap;
  }
  const reps = Math.max(1, Math.ceil(minRun / x));
  const letters = [];
  for (let r = 0; r < reps; r++) for (const l of one) letters.push({ ch: l.ch, t: l.t + r * x });
  return { letters, length: x * reps };
}

// ---------------- Shaders ----------------

const vert = /* glsl */`
  attribute vec4 aBox;    // the glyph's quad, cap units about the letter's middle: x0, y0, x1, y1
  attribute vec4 aUv;     // its place in the atlas: u0, v (bottom), u1, v (top)
  attribute vec4 aRow;    // its row: y (world, the wall's frame), the run's length, slide (world per screen), cap
  attribute vec4 aLook;   // the letter's middle along its run; opacity; outline half-width (0: filled); tint
  uniform float uScroll;  // screens past where the section rests
  uniform float uLift;    // world units the wall has risen
  uniform float uSpan;    // the rows' height, top to bottom, after which they repeat
  uniform vec2 uCenter;   // the middle of the screen, world
  uniform float uTilt, uZ;
  varying vec2 vUv;
  varying vec2 vScreen;
  varying float vAlpha;
  varying float vStroke;
  varying float vTint;
  void main() {
    vec2 k = position.xy + 0.5;
    vec2 q = mix(aBox.xy, aBox.zw, k) * aRow.w;
    // In the wall's frame (tilted): the page's lift is straight up the screen, so partly along the rows.
    float s = sin(uTilt), c = cos(uTilt);
    float run = aRow.y;
    float x = mod(aLook.x + uScroll * aRow.z + uLift * s, run) - 0.5 * run;
    float y = mod(aRow.x + uLift * c + 0.5 * uSpan, uSpan) - 0.5 * uSpan;
    vec2 p = vec2(x, y) + q;
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + uCenter;
    vUv = mix(aUv.xy, aUv.zw, k);
    vAlpha = aLook.y;
    vStroke = aLook.z;
    vTint = aLook.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, uZ, 1.0);
    vScreen = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
  }
`;
const frag = /* glsl */`
  #include <packing>
  uniform sampler2D tAtlas;
  uniform sampler2D tDepth;      // the scene's depth (RGBADepthPacking)
  uniform vec2 uDepthTexel;
  uniform float uHasDepth, uNear, uFar, uDist;
  uniform float uBottomH;        // the scene's bottom blur band (OverlayEffects.js BOTTOM_BLUR)
  uniform vec3 uColor, uAccent, uAccent2;
  uniform float uOpacity;
  uniform float uCalm, uBlurPx;  // the scene's focus pull behind copy (sceneCalm.js), and its blur in device px
  uniform float uFrom, uTo, uSoft; // the section's grey (main.js): screen y of its leading and trailing edges
  varying vec2 vUv;
  varying vec2 vScreen;
  varying float vAlpha;
  varying float vStroke;
  varying float vTint;
  float coveredAt(vec2 p) {
    float d = -orthographicDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, p)), uNear, uFar);
    return step(d, uDist - 1.0);
  }
  // 1 where the head, its hair or the shoulders are in front: five lookups, so an edge is soft, wider in the
  // blurred band at the bottom of the screen.
  float covered(float b) {
    if (uHasDepth < 0.5) return 0.0;
    vec2 o = uDepthTexel * mix(0.75, 9.0, b);
    float c = 2.0 * coveredAt(vScreen) + coveredAt(vScreen + o) + coveredAt(vScreen - o)
      + coveredAt(vScreen + vec2(o.x, -o.y)) + coveredAt(vScreen + vec2(-o.x, o.y));
    return c / 6.0;
  }
  void main() {
    float sd = texture2D(tAtlas, vUv).r;
    float w = max(fwidth(sd), 1e-4);
    // Sharp, but softened through the bottom band as the scene there is, and with the scene's focus pull.
    float b = pow(1.0 - smoothstep(0.0, uBottomH, vScreen.y), 1.35);
    float soft = min(0.5, w * (0.75 + 2.5 * b + uBlurPx * uCalm));
    float a = vStroke > 0.0
      ? 1.0 - smoothstep(vStroke - soft, vStroke + soft, abs(sd - 0.5))
      : smoothstep(0.5 - soft, 0.5 + soft, sd);
    // Where the section's grey is (as the background's shader has it: y from the top).
    float ys = 1.0 - vScreen.y;
    a *= smoothstep(uFrom - uSoft, uFrom + uSoft, ys) * (1.0 - smoothstep(uTo - uSoft, uTo + uSoft, ys));
    a *= vAlpha * uOpacity;
    if (a < 0.003) discard;
    a *= 1.0 - covered(b);
    vec3 col = vTint < 0.5 ? uColor : vTint < 1.5 ? uAccent : uAccent2;
    gl_FragColor = vec4(col * (1.0 - 0.25 * uCalm), a);
  }
`;

// ---------------- The wall ----------------

/**
 * @param {object} o
 * @param {THREE.OrthographicCamera} o.camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => (THREE.WebGLRenderTarget|null)} o.getDepthTarget  the scene's depth (main.js)
 */
export function createCraftLines({ camera, renderer, getDepthTarget }) {
  const wallScene = new THREE.Scene();
  const pass = new RenderPass(wallScene, camera);
  pass.clear = false;
  pass.enabled = false;

  // Each row's middle, from the top row's at 0 down; the rows' height includes a gap after the last, as between
  // any two, since they repeat top to bottom as often as it takes to cover the screen.
  const ys = [];
  let y = 0;
  ROWS.forEach((r, i) => {
    if (i) y -= P.gap * Math.max(r.cap, ROWS[i - 1].cap) + (ROWS[i - 1].cap + r.cap) / 2;
    ys.push(y);
  });
  const first = ROWS[0].cap, last = ROWS[ROWS.length - 1].cap;
  const height = -y + (first + last) / 2 + P.gap * Math.max(first, last);

  const geo = new THREE.InstancedBufferGeometry();
  {
    const plane = new THREE.PlaneGeometry(1, 1);
    geo.index = plane.index;
    geo.setAttribute('position', plane.attributes.position);
  }

  const uniforms = {
    tAtlas: { value: null },
    tDepth: { value: null }, uDepthTexel: { value: new THREE.Vector2(1, 1) }, uHasDepth: { value: 0 },
    uNear: { value: camera.near }, uFar: { value: camera.far }, uDist: { value: 240 },
    uBottomH: { value: BOTTOM_BLUR.height },
    uColor: { value: new THREE.Color(COLOR) }, uAccent: { value: new THREE.Color(ACCENT) }, uAccent2: { value: new THREE.Color(ACCENT2) }, uOpacity: { value: 1 },
    uCalm: { value: 0 }, uBlurPx: { value: 10 },
    uFrom: { value: 9 }, uTo: { value: 9 }, uSoft: { value: 0.45 },
    uScroll: { value: 0 }, uLift: { value: 0 }, uSpan: { value: height },
    uCenter: { value: new THREE.Vector2() }, uTilt: { value: P.tilt }, uZ: { value: P.z },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    extensions: { derivatives: true },
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  wallScene.add(mesh);

  // The letters, for a view of the given size: each row's text long enough to run past both sides of the screen
  // (tilted) before it repeats, and the rows repeated top to bottom to run past its top and bottom, so a letter
  // or a row only ever wraps round out of sight. Rebuilt only if the view outgrows them (a wider window).
  let atlas = null, built = { run: 0, span: 0 };
  function build(viewW, viewH) {
    const c = Math.cos(P.tilt), s = Math.sin(P.tilt);
    const needRun = Math.max(P.minRun, viewW * c + viewH * s + 2 * MAX_CAP);
    const needSpan = Math.max(P.minSpan, viewW * s + viewH * c + 2 * MAX_CAP);
    if (built.run >= needRun && built.span >= needSpan) return;
    const runs = ROWS.map((r) => rowRun(r, needRun));
    if (!atlas) {
      const chars = new Set();
      for (const r of runs) for (const l of r.letters) chars.add(l.ch);
      atlas = buildAtlas([...chars]);
      uniforms.tAtlas.value = atlas.tex;
    }
    const reps = Math.max(1, Math.ceil(needSpan / height));
    const span = height * reps;
    const top = span / 2 - first / 2 - (P.gap * Math.max(first, last)) / 2;
    const N = reps * runs.reduce((n, r) => n + r.letters.length, 0);
    const aBox = new Float32Array(N * 4), aUv = new Float32Array(N * 4), aRow = new Float32Array(N * 4), aLook = new Float32Array(N * 4);
    let i = 0;
    for (let rep = 0; rep < reps; rep++) {
      ROWS.forEach((row, ri) => {
        const yRow = top + ys[ri] - rep * height;
        const stroke = row.kind === 'line' ? (P.stroke * ATLAS_CAP) / (2 * ATLAS_PAD) : 0;
        for (const l of runs[ri].letters) {
          const g = atlas.glyphs.get(l.ch);
          if (g) { aBox.set(g.box, i * 4); aUv.set(g.uv, i * 4); }
          aRow.set([yRow, runs[ri].length, row.slide * P.slide, row.cap], i * 4);
          aLook.set([l.t, row.alpha, stroke, row.tint || 0], i * 4);
          i++;
        }
      });
    }
    geo.setAttribute('aBox', new THREE.InstancedBufferAttribute(aBox, 4));
    geo.setAttribute('aUv', new THREE.InstancedBufferAttribute(aUv, 4));
    geo.setAttribute('aRow', new THREE.InstancedBufferAttribute(aRow, 4));
    geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(aLook, 4));
    geo.instanceCount = N;
    uniforms.uSpan.value = span;
    built = { run: needRun, span: needSpan };
  }
  const viewSize = () => {
    const zoom = camera.zoom || 1;
    return [(camera.right - camera.left) / zoom, (camera.top - camera.bottom) / zoom];
  };

  /**
   * Per frame.
   * @param {object} s
   * @param {number} s.u          screens past where the section rests (its middle at the screen's middle)
   * @param {number} s.perScreen  world units the page moves per screen of scroll
   * @param {number} s.from       the section's grey: screen y (0 top, 1 bottom) of its leading edge ...
   * @param {number} s.to         ... and of its trailing edge (main.js, updateCraftWash)
   * @param {number} s.soft       half-width of those edges
   * @param {boolean} [s.still]   reduced motion: the rows don't slide
   * @param {boolean} [s.hidden]  (a project is open over the page)
   */
  function update({ u, perScreen, from, to, soft, still = false, hidden = false }) {
    // Shown while any of the grey is on screen.
    const visible = !hidden && from - soft < 1 && to + soft > 0 && from - soft < to + soft;
    pass.enabled = visible;
    if (!visible) return;
    build(...viewSize());
    uniforms.uFrom.value = from; uniforms.uTo.value = to; uniforms.uSoft.value = soft;
    uniforms.uScroll.value = still ? 0 : u;
    uniforms.uLift.value = u * perScreen * P.lift;
    uniforms.uCenter.value.set(
      camera.position.x + (camera.left + camera.right) / 2,
      camera.position.y + (camera.top + camera.bottom) / 2,
    );
    uniforms.uDist.value = camera.position.z - P.z;
    uniforms.uNear.value = camera.near;
    uniforms.uFar.value = camera.far;
    const depth = getDepthTarget();
    uniforms.tDepth.value = depth ? depth.texture : null;
    uniforms.uHasDepth.value = depth ? 1 : 0;
    if (depth) uniforms.uDepthTexel.value.set(1 / Math.max(1, depth.width), 1 / Math.max(1, depth.height));
  }

  /** The scene's focus pull (0..1, sceneCalm.js): the letters soften and step back with it. */
  function setCalm(c) {
    uniforms.uCalm.value = c;
    uniforms.uBlurPx.value = CALM_BLUR_PX * Math.min(2, renderer.getPixelRatio());
  }

  /** Draws the atlas and compiles the shader ahead of the section (main.js, under the loading screen). */
  function prewarm() {
    try { build(...viewSize()); renderer.compile(wallScene, camera); } catch {}
  }

  /** Light mode's share (0..1, main.js): the type turns from white to a dark ink. */
  const pairs = [[uniforms.uColor, COLOR, INK], [uniforms.uAccent, ACCENT, INK_ACCENT], [uniforms.uAccent2, ACCENT2, INK_ACCENT2]]
    .map(([u, a, b]) => [u, new THREE.Color(a), new THREE.Color(b)]);
  function setInk(k) { for (const [u, a, b] of pairs) u.value.copy(a).lerp(b, k); }

  return { pass, update, prewarm, setCalm, setInk };
}
