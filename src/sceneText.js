// EYE CANDY, BEYOND PRETTY and the tagline are drawn into the 3D scene's picture, in the middle of the head's
// hair: some strands pass in front of them, others behind (textZ). They're drawn in a pass of their own after the glass (and
// before the grain), so the reeds and their frost never touch them — nor smear them into the reeds around them
// — and the scene's colour grade leaves their colours as designed. What covers them is decided against the
// scene's depth (the target main.js renders for the glass), as if they stood at textZ. As they near the top of
// the screen they blur away progressively.
//
// The page's own elements keep running their animations (eyeCandyAnim.js, beyondSvgAnim.js, the tagline's
// reveal); they are only made invisible. Each frame this copies what they show onto canvases — a small SVG
// renderer that understands what those SVGs use (masks of stroked paths and gradient rects, gradient and
// currentColor fills) — and lays the planes where the elements are on screen. If this never runs (no WebGL),
// the page's own text stays visible.
//
// A copy is redrawn only when its drawing changes: the animations count their renders on the SVG element
// (svg.__drawn, bumped by eyeCandyAnim.js and beyondSvgAnim.js), and the tagline is compared by its inline
// style. Scrolling alone only moves the planes. (Redrawing and re-uploading all three on every scroll frame
// cost phones frames in section 2.)
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { BOTTOM_BLUR } from './effects/OverlayEffects.js';

// Where the text stands in depth (the camera is at z 200, the glass at about z 0, the background plane at z −80):
// level with the glass, in the middle of the hair. The sculpted foreground strands sweep over the words and
// the warm back strands pass behind them, and as the hair moves in the wind, strands drift in and out of the
// letters.
let textZ = -0.5;

// Progressive blur near the top of the screen, per pixel: none below BLUR_FROM, growing to BLUR_MAX_VH at
// BLUR_TO (the screen's top edge). Screen fractions from the top. If the words rest higher than BLUR_FROM, the
// band starts just above them instead (so they rest sharp), and is never shorter than BLUR_MIN_SPAN.
const BLUR_FROM = 0.36, BLUR_TO = 0.0, BLUR_MIN_SPAN = 0.14;
const BLUR_MAX_VH = 0.045; // ≈40px on a 900px screen
// Entering from the bottom: while the words are still on their way up (their section's top below ENTER_DONE of the
// screen), a grainy progressive blur rises from the bottom edge: none above ENTER_FROM, growing to ENTER_MAX_VH
// at the edge, scaled by how far they still have to go, so it dissolves as they arrive and returns on the way
// back. Its samples are scattered over the sharp picture and reshuffled about 24 times a second, so the blur
// itself reads as moving film grain, and the lowest part breaks up into grain.
const ENTER_FROM = 0.55, ENTER_MAX_VH = 0.06, ENTER_DONE = 0.04, ENTER_FULL = 0.5;
// The planes reach past their element by this much (a share of BLUR_MAX), so a blurred edge isn't cut off.
const PAD_OF_BLUR = 1.25;

const vert = /* glsl */`
  uniform vec2 uYToScreen;       // canvas y (0 top) → screen y: scale, offset (see canvasBox)
  varying vec2 vUv;
  varying float vYTop;
  varying vec2 vScreen;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vScreen = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
    vYTop = (1.0 - vScreen.y) * uYToScreen.x + uYToScreen.y; // 0 at the top of the screen, 1 at the bottom
  }
`;
// Blur: an average over a small disc, sampled on a golden-angle spiral turned per pixel, from a mip level that
// already smooths the gaps between samples. Premultiplied, so edges don't darken.
const frag = /* glsl */`
  #include <packing>
  uniform sampler2D map;
  uniform float uBlurFrom, uBlurTo, uBlurMaxPx, uTexPx; // uTexPx: texture px per CSS px
  uniform vec2 uTexSize;
  uniform vec2 uPadUv;           // share of the plane, on each side, that is padding around the element
  uniform float uOpacity;
  uniform float uEnterFrom, uEnterMaxPx, uEnter, uGrainSeed;
  uniform float uBottomH;        // the scene's bottom blur band (OverlayEffects.js BOTTOM_BLUR)
  uniform sampler2D tDepth;      // the scene's depth (RGBADepthPacking)
  uniform vec2 uDepthTexel;      // 1 / its size
  uniform float uNear, uFar, uTextDist;
  varying vec2 vUv;
  varying float vYTop;
  varying vec2 vScreen;
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  #if __VERSION__ >= 300
    #define TEXT_TEX_LOD(s, p, l) textureLod(s, p, l)
  #else
    #define TEXT_TEX_LOD(s, p, l) texture2D(s, p)
  #endif
  float inside(vec2 p) { return step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0); }
  vec4 textSample() {
    vec2 tuv = (vUv - uPadUv) / (1.0 - 2.0 * uPadUv); // the element's own 0..1
    float t = 1.0 - smoothstep(uBlurTo, uBlurFrom, vYTop);
    float rTop = uBlurMaxPx * pow(t, 1.6);
    float tEnter = uEnter * smoothstep(uEnterFrom, 1.0, vYTop);
    float rEnter = uEnterMaxPx * pow(tEnter, 1.4);
    float rPx = max(rTop, rEnter);
    // 1 where the entering blur is the one at work: grainy (sharp level, reshuffled each grain frame).
    float grainy = rEnter > rTop ? 1.0 : 0.0;
    vec4 sharp = texture2D(map, tuv) * inside(tuv);
    vec4 result = sharp;
    // Below a pixel or so of blur the sharp image is used, handing over to the blurred one smoothly: a hard
    // switch from one to the other showed as a thin line across the words.
    if (rPx > 0.2) {
      float rTex = rPx * uTexPx;
      float lod = log2(max(rTex * 0.3, 1.0)) * (1.0 - grainy);
      float rot = hash12(gl_FragCoord.xy + grainy * uGrainSeed * vec2(37.0, 17.0)) * 6.2831853;
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 20; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 20.0) * rTex;
        float a = fi * 2.39996323 + rot;
        vec2 q = tuv + vec2(cos(a), sin(a)) * r / uTexSize;
        // Explicit level: implicit derivatives aren't reliable inside a branch.
        vec4 c = TEXT_TEX_LOD(map, q, lod) * inside(q);
        acc += vec4(c.rgb * c.a, c.a);
      }
      acc /= 20.0;
      vec4 blurred = acc.a > 0.0001 ? vec4(acc.rgb / acc.a, acc.a) : vec4(0.0);
      result = mix(sharp, blurred, smoothstep(0.2, 1.2, rPx));
    }
    return result;
  }
  // 1 where something in the scene (the head, its hair) is in front of the text. Nine lookups around the pixel,
  // so the edge of a strand is soft, not stepped at the depth target's resolution — and wider toward the bottom
  // of the screen, where the scene is blurred, so the text's edge there is as soft as the bust in front of it.
  float coveredAt(vec2 p) {
    float d = -orthographicDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, p)), uNear, uFar);
    return step(d, uTextDist - 0.5);
  }
  float covered() {
    float b = pow(1.0 - smoothstep(0.0, uBottomH, vScreen.y), 1.35);
    vec2 o = uDepthTexel * mix(0.5, 9.0, b);
    float c = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += coveredAt(vScreen + vec2(float(i), float(j)) * o);
    return c / 9.0;
  }
  void main() {
    vec4 t = textSample();
    if (t.a < 0.004) discard;
    // The entering edge breaks up into grain: each pixel loses some of its cover, more toward the bottom.
    float tEnter = uEnter * smoothstep(uEnterFrom, 1.0, vYTop);
    float n = hash12(gl_FragCoord.xy * 0.5 + uGrainSeed * vec2(13.0, 7.0));
    t.a *= 1.0 - pow(tEnter, 1.5) * 0.85 * n;
    float a = t.a * uOpacity * (1.0 - covered());
    if (a < 0.004) discard;
    gl_FragColor = vec4(t.rgb, a);
  }
`;

// ---------------- A small SVG renderer for these SVGs ----------------

// Parsed paths, by their d (the outlines never change, only how they're stroked and masked).
const pathCache = new Map();
function pathFor(d) {
  let p = pathCache.get(d);
  if (!p) { p = new Path2D(d); pathCache.set(d, p); }
  return p;
}

function parseDash(value) {
  if (!value || value === 'none') return [];
  return String(value).split(/[\s,]+/).map(parseFloat).filter((n) => Number.isFinite(n) && n >= 0);
}

function gradientFor(ctx, svg, ref, colorFallback, { mask = false } = {}) {
  const id = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(ref || '')?.[1];
  const g = id ? svg.ownerDocument.getElementById(id) : null;
  if (!g || g.tagName.toLowerCase() !== 'lineargradient') return null;
  const num = (k, d) => { const v = g.getAttribute(k); return v == null ? d : parseFloat(v); };
  const grad = ctx.createLinearGradient(num('x1', 0), num('y1', 0), num('x2', 1), num('y2', 0));
  for (const stop of g.querySelectorAll('stop')) {
    const off = Math.max(0, Math.min(1, parseFloat(stop.getAttribute('offset')) || 0));
    let color = stop.getAttribute('stop-color') || colorFallback || 'black';
    const op = stop.getAttribute('stop-opacity');
    const c = new THREE.Color(color);
    const a = op == null ? 1 : Math.max(0, Math.min(1, parseFloat(op)));
    // In a mask, a stop's opacity is its weight; its colour says whether it adds (white) or removes (black).
    grad.addColorStop(off, `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`);
  }
  if (mask) grad.__erase = new THREE.Color(g.querySelector('stop')?.getAttribute('stop-color') || 'white').getHSL({}).l < 0.5;
  return grad;
}

function drawMask(mctx, svg, mask) {
  for (const n of mask.children) {
    if (n.style && n.style.visibility === 'hidden') continue;
    const tag = n.tagName.toLowerCase();
    if (tag === 'path') {
      const d = n.getAttribute('d');
      if (!d) continue;
      const stroke = n.style.stroke || n.getAttribute('stroke');
      const p = pathFor(d);
      if (stroke && stroke !== 'none') {
        mctx.globalCompositeOperation = 'source-over';
        mctx.strokeStyle = '#fff';
        mctx.lineWidth = parseFloat(n.style.strokeWidth || n.getAttribute('stroke-width') || '1');
        mctx.lineCap = n.getAttribute('stroke-linecap') || 'butt';
        mctx.lineJoin = n.getAttribute('stroke-linejoin') || 'miter';
        const dash = parseDash(n.style.strokeDasharray || n.getAttribute('stroke-dasharray'));
        mctx.setLineDash(dash.length ? dash : []);
        mctx.lineDashOffset = parseFloat(n.style.strokeDashoffset || n.getAttribute('stroke-dashoffset') || '0') || 0;
        mctx.stroke(p);
        mctx.setLineDash([]);
      }
    } else if (tag === 'rect') {
      const x = parseFloat(n.getAttribute('x')) || 0, y = parseFloat(n.getAttribute('y')) || 0;
      const w = parseFloat(n.getAttribute('width')) || 0, h = parseFloat(n.getAttribute('height')) || 0;
      const fill = n.getAttribute('fill');
      const grad = gradientFor(mctx, svg, fill, 'white', { mask: true });
      if (grad) {
        mctx.globalCompositeOperation = grad.__erase ? 'destination-out' : 'source-over';
        mctx.fillStyle = grad;
      } else {
        const erase = fill && new THREE.Color(fill).getHSL({}).l < 0.5;
        mctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
        mctx.fillStyle = '#fff';
      }
      mctx.fillRect(x, y, w, h);
    }
  }
  mctx.globalCompositeOperation = 'source-over';
}

function drawFills(ctx, svg, node, color) {
  const paths = node.tagName.toLowerCase() === 'path' ? [node] : node.querySelectorAll('path');
  for (const p of paths) {
    const d = p.getAttribute('d');
    if (!d) continue;
    const fill = p.getAttribute('fill') || 'black';
    ctx.fillStyle = fill === 'currentColor' ? color : (gradientFor(ctx, svg, fill, color) || fill);
    ctx.fill(pathFor(d), p.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero');
  }
}

/** Draws an SVG with its masked content onto a canvas of w × h px (color: its currentColor). */
function drawSvg(svg, canvas, scratch, color) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const vb = svg.viewBox.baseVal;
  if (!vb || !vb.width) return;
  const sx = w / vb.width, sy = h / vb.height;
  for (const node of svg.querySelectorAll('[mask]')) {
    const id = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(node.getAttribute('mask') || '')?.[1];
    const mask = id ? svg.ownerDocument.getElementById(id) : null;
    if (!mask) continue;
    for (const c of scratch) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
    const [mc, cc] = scratch;
    const mctx = mc.getContext('2d'), cctx = cc.getContext('2d');
    for (const x of [mctx, cctx]) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(sx, 0, 0, sy, -vb.x * sx, -vb.y * sy); }
    drawMask(mctx, svg, mask);
    drawFills(cctx, svg, node, color);
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.globalCompositeOperation = 'destination-in';
    cctx.drawImage(mc, 0, 0);
    cctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(cc, 0, 0);
  }
}

/** Draws a block of plain text (the tagline) as the page lays it out. */
function drawText(el, canvas, scale) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const cs = getComputedStyle(el);
  // Lines as the markup breaks them (innerText can be empty while the reveal keeps it visibility: hidden).
  const lines = [''];
  for (const n of el.childNodes) {
    if (n.nodeName === 'BR') lines.push('');
    else lines[lines.length - 1] += n.textContent;
  }
  for (let i = 0; i < lines.length; i++) lines[i] = lines[i].replace(/\s+/g, ' ').trim();
  const size = parseFloat(cs.fontSize) || 14;
  const lh = cs.lineHeight === 'normal' ? size * 1.2 : parseFloat(cs.lineHeight);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  ctx.fillStyle = cs.color;
  ctx.textBaseline = 'alphabetic';
  const blur = /blur\(([\d.]+)px\)/.exec(cs.filter || '')?.[1];
  if (blur && 'filter' in ctx) ctx.filter = `blur(${blur}px)`;
  const m = ctx.measureText('Hg');
  const asc = m.fontBoundingBoxAscent ?? size * 0.8, desc = m.fontBoundingBoxDescent ?? size * 0.2;
  const padTop = parseFloat(cs.paddingTop) || 0, padLeft = parseFloat(cs.paddingLeft) || 0;
  lines.forEach((line, i) => {
    const text = cs.textTransform === 'uppercase' ? line.toUpperCase() : line;
    ctx.fillText(text, padLeft, padTop + i * lh + (lh - asc - desc) / 2 + asc);
  });
  ctx.filter = 'none';
}

// ---------------- The planes ----------------

/**
 * @param {object} o
 * @param {THREE.OrthographicCamera} o.camera     the scene's camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => (THREE.WebGLRenderTarget|null)} o.getDepthTarget  the scene's depth (main.js)
 * @returns {{ pass: RenderPass, setEnabled(on: boolean): void, update(): void, setDepth(z: number): void }}
 */
export function createSceneText({ camera, renderer, getDepthTarget }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const textScene = new THREE.Scene();
  const pass = new RenderPass(textScene, camera);
  pass.clear = false;
  const shared = {
    uBlurFrom: { value: BLUR_FROM }, uBlurTo: { value: BLUR_TO }, uBlurMaxPx: { value: 0 },
    uEnterFrom: { value: ENTER_FROM }, uEnterMaxPx: { value: 0 }, uEnter: { value: 0 }, uGrainSeed: { value: 0 },
    tDepth: { value: null }, uDepthTexel: { value: new THREE.Vector2(1, 1) },
    uNear: { value: camera.near }, uFar: { value: camera.far }, uTextDist: { value: camera.position.z - textZ },
    uBottomH: { value: BOTTOM_BLUR.height },
    uYToScreen: { value: new THREE.Vector2(1, 0) },
  };
  const scratch = [document.createElement('canvas'), document.createElement('canvas')];

  const items = [
    { key: 'eye', find: () => document.querySelector('.section-heading-eyecandy .eyecandy-svg'), kind: 'svg' },
    { key: 'beyond', find: () => document.querySelector('#beyond-pretty-container .bp-layer--sharp .beyond-svg'), kind: 'svg', opacityFrom: () => document.getElementById('beyond-pretty-container') },
    { key: 'pretty', find: () => document.querySelector('#beyond-pretty-container .bp-layer--sharp .pretty-svg'), kind: 'svg', opacityFrom: () => document.getElementById('beyond-pretty-container') },
    { key: 'tagline', find: () => document.querySelector('.content-section[data-section="2"] .section-tagline'), kind: 'text', opacityFrom: (el) => el },
  ].map((it) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearMipmapLinearFilter; // mips: the blur samples a smoother level
    tex.generateMipmaps = true;
    const own = { map: { value: tex }, uTexPx: { value: 1 }, uTexSize: { value: new THREE.Vector2(2, 2) }, uPadUv: { value: new THREE.Vector2(0, 0) } };
    const uniforms = { ...shared, ...own, uOpacity: { value: 1 } };
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const mesh = new THREE.Mesh(quad, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    textScene.add(mesh);
    return { ...it, el: null, canvas, tex, own, mesh, sig: '', size: '', color: '', mipsStale: false };
  });

  let enabled = false;
  const v = new THREE.Vector3();

  /**
   * Screen rect (CSS px), padded by pad px all round → the plane's place in front of the camera. Mapped into the
   * canvas's own box (box), not the window: on portrait phones the canvas is taller than the screen (main.js
   * handleResize) and keeps its size while the browser's toolbars come and go, so the window's height (which changes
   * as they do, mid-scroll) put the words too low, stretched them, and made them jump as the toolbar moved.
   */
  const place = (it, r, pad, box) => {
    const cx = (r.left + r.width / 2 - box.left) / box.width, cy = (r.top + r.height / 2 - box.top) / box.height;
    v.set(cx * 2 - 1, 1 - cy * 2, 0).unproject(camera);
    it.mesh.position.set(v.x, v.y, textZ);
    const worldW = (camera.right - camera.left) / camera.zoom, worldH = (camera.top - camera.bottom) / camera.zoom;
    it.mesh.scale.set(((r.width + 2 * pad) / box.width) * worldW, ((r.height + 2 * pad) / box.height) * worldH, 1);
    it.own.uPadUv.value.set(pad / (r.width + 2 * pad), pad / (r.height + 2 * pad));
  };

  function setEnabled(on) {
    enabled = on;
    pass.enabled = on;
    document.documentElement.classList.toggle('scene-text', on);
    if (!on) items.forEach((it) => { it.mesh.visible = false; });
  }

  // The blur band starts above where the words rest when their section is in place, so they always rest
  // sharp. On phones they rest near the top of the screen, so there they only blur as they leave.
  const topOf = (node) => { let t = 0; for (let n = node; n; n = n.offsetParent) t += n.offsetTop || 0; return t; };
  const reduceMotionMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const reduceMotion = () => reduceMotionMQ.matches;
  // Measured once per window size (and font load), not every frame: reading offsetTop chains each frame forced
  // a style and layout pass whenever the page's animations had just changed something.
  // (Also once a second, in case the layout shifted.)
  let bandKey = '', bandAt = 0;
  let restTop = NaN; // the heading's place in its section, in screen heights: where it rests on screen
  const updateBand = () => {
    const key = `${window.innerWidth}x${window.innerHeight}|${document.fonts?.status}|${reduceMotion()}`;
    const now = performance.now();
    if (key === bandKey && now - bandAt < 1000) return;
    bandAt = now;
    const heading = document.querySelector('.content-section[data-section="2"] .section-heading-eyecandy');
    const section = heading?.closest('.content-section');
    if (!heading || !section) return;
    const restTopVh = (topOf(heading) - topOf(section)) / window.innerHeight;
    const from = Math.min(BLUR_FROM, restTopVh - 0.02);
    shared.uBlurFrom.value = from;
    shared.uBlurTo.value = Math.min(BLUR_TO, from - BLUR_MIN_SPAN);
    shared.uBlurMaxPx.value = reduceMotion() ? 0 : BLUR_MAX_VH * window.innerHeight;
    shared.uEnterMaxPx.value = reduceMotion() ? 0 : ENTER_MAX_VH * window.innerHeight;
    restTop = restTopVh;
    bandKey = key;
  };

  /** Per frame, before the composer renders. */
  function update() {
    if (!enabled) return;
    updateBand();
    const depth = getDepthTarget();
    shared.tDepth.value = depth ? depth.texture : null;
    if (depth) shared.uDepthTexel.value.set(1 / Math.max(1, depth.width), 1 / Math.max(1, depth.height));
    shared.uNear.value = camera.near;
    shared.uFar.value = camera.far;
    const H = window.innerHeight;
    const box = renderer.domElement.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) { pass.enabled = false; return; }
    // The blur band is measured on the screen; the shader knows where it is on the canvas.
    shared.uYToScreen.value.set(box.height / H, box.top / H);
    const pr = Math.min(2, renderer.getPixelRatio());
    let any = false;
    // How far section 2 still has to rise: its heading's distance below where it rests, in screens.
    const heading = items[0].el && items[0].el.isConnected ? items[0].el : null;
    const left = heading && Number.isFinite(restTop) ? heading.getBoundingClientRect().top / H - restTop : 0;
    const enter = Math.min(1, Math.max(0, (left - ENTER_DONE) / (ENTER_FULL - ENTER_DONE)));
    shared.uEnter.value = enter * enter * (3 - 2 * enter);
    shared.uGrainSeed.value = Math.floor(performance.now() / 42) % 997; // ~24 grain frames a second
    for (const it of items) {
      if (!it.el || !it.el.isConnected) it.el = it.find();
      const el = it.el;
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const onScreen = !!depth && r.width > 0 && r.bottom > -H * 0.1 && r.top < H * 1.1;
      it.mesh.visible = onScreen;
      // Drawn and uploaded a screen or two ahead (screen 1 for section 2's words), so the first scroll toward
      // them doesn't also pay for drawing their canvases and uploading them to the GPU.
      const near = r.width > 0 && r.bottom > -H && r.top < H * 2.5;
      if (!onScreen && !near) continue;
      if (onScreen) any = true;
      place(it, r, Math.ceil(Math.max(shared.uBlurMaxPx.value, shared.uEnterMaxPx.value * shared.uEnter.value) * PAD_OF_BLUR), box);
      const src = it.opacityFrom ? it.opacityFrom(el) : null;
      // The animations set opacity inline; reading that avoids a style recalculation per frame.
      const op = src ? parseFloat(src.style.opacity !== '' ? src.style.opacity : getComputedStyle(src).opacity) : 1;
      it.mesh.material.uniforms.uOpacity.value = Number.isFinite(op) ? op : 1;
      // Redraw only when what it shows has changed: its size, or its drawing (the SVGs' render count, the
      // tagline's inline style). A change made after this frame's update is picked up on the next.
      const cw = Math.max(2, Math.round(r.width * pr)), ch = Math.max(2, Math.round(r.height * pr));
      const drawn = it.kind === 'text' ? `${el.style.cssText}|${document.fonts?.status}` : el.__drawn;
      const sig = `${cw}x${ch}|${drawn}`;
      // Mipmaps (which the blur reads) are only rebuilt where the blur can reach: near the top band. While the
      // words build lower down, each redraw uploads the picture alone; the mips catch up, once, as they near it.
      const nearBand = r.top < (shared.uBlurFrom.value + 0.15) * H;
      if (sig === it.sig) {
        if (it.mipsStale && nearBand) { it.tex.generateMipmaps = true; it.tex.needsUpdate = true; it.mipsStale = false; }
        continue;
      }
      it.sig = sig;
      const size = `${cw}x${ch}`;
      let fresh = false;
      if (size !== it.size) {
        it.size = size;
        it.color = it.kind === 'svg' ? getComputedStyle(el).color : ''; // currentColor; it doesn't animate
        if (it.canvas.width !== cw || it.canvas.height !== ch) {
          it.canvas.width = cw; it.canvas.height = ch;
          it.tex.dispose(); // reallocate at the new size
          fresh = true;
        }
        it.own.uTexSize.value.set(cw, ch);
        it.own.uTexPx.value = cw / Math.max(1, r.width);
      }
      if (it.kind === 'svg') drawSvg(el, it.canvas, scratch, it.color);
      else drawText(el, it.canvas, pr);
      // A new texture needs its whole mip chain; after that, level 0 alone keeps the older levels in place.
      const mips = fresh || !it.mipped || nearBand;
      it.tex.generateMipmaps = mips;
      it.mipsStale = !mips;
      if (mips) it.mipped = true;
      it.tex.needsUpdate = true;
      if (!onScreen) renderer.initTexture(it.tex); // upload now, while it costs nothing visible
    }
    // Nothing on screen: skip the pass.
    pass.enabled = any;
  }

  /** Compiles the planes' shader ahead of their first appearance (main.js, under the loading screen). */
  function prewarm() {
    try { renderer.compile(textScene, camera); } catch {}
  }

  /** Where the text stands in depth (world z): what of the head is in front of it. */
  function setDepth(z) {
    textZ = z;
    shared.uTextDist.value = camera.position.z - z;
  }

  return { pass, setEnabled, update, setDepth, prewarm };
}
