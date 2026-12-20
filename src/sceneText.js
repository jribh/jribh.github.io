// EYE CANDY, BEYOND PRETTY and the tagline are drawn into the 3D scene's picture, behind the head and all its
// hair (textZ). They're drawn in a pass of their own after the glass (and
// before the grain), so the reeds and their frost never touch them â€” nor smear them into the reeds around them
// â€” and the scene's colour grade leaves their colours as designed. What covers them is decided against the
// scene's depth (the target main.js renders for the glass), as if they stood at textZ. As they near the top of
// the screen they blur away progressively. BEYOND PRETTY's letters have rounded edges, lit by a light that
// follows the cursor (bevelShade).
//
// The page's own elements keep running their animations (eyeCandyAnim.js, beyondSvgAnim.js, the tagline's
// reveal); they are only made invisible. Each frame this copies what they show onto canvases â€” a small SVG
// renderer that understands what those SVGs use (masks of stroked paths and gradient rects, gradient and
// currentColor fills) â€” and lays the planes where the elements are on screen. If this never runs (no WebGL),
// the page's own text stays visible.
//
// A copy is redrawn only when its drawing changes: the animations count their renders on the SVG element
// (svg.__drawn, bumped by eyeCandyAnim.js and beyondSvgAnim.js), and the tagline is compared by its inline
// style. Scrolling alone only moves the planes. (Redrawing and re-uploading all three on every scroll frame
// cost phones frames in section 2.)
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { BOTTOM_BLUR } from './effects/OverlayEffects.js';
import { iridUniforms, IRID_LIGHT_GLSL } from './iridescence.js';

// Where the text stands in depth (the camera is at z 200, the background plane at z -80): behind the head and all its
// hair, in front of the room. The glass hair sees the words through a layer of their own (LAYER_SCALE of the
// picture's size) and bends them (iridescence.js, iridThroughGlass).
let textZ = -50;
const LAYER_SCALE = 0.5;

// Progressive blur near the top of the screen, per pixel: none below BLUR_FROM, growing to BLUR_MAX_VH at
// BLUR_TO (the screen's top edge). Screen fractions from the top. If the words rest higher than BLUR_FROM, the
// band starts just above them instead (so they rest sharp), and is never shorter than BLUR_MIN_SPAN.
const BLUR_FROM = 0.36, BLUR_TO = 0.0, BLUR_MIN_SPAN = 0.14;
const BLUR_MAX_VH = 0.045; // â‰ˆ40px on a 900px screen
// The planes reach past their element by this much (a share of BLUR_MAX), so a blurred edge isn't cut off.
const PAD_OF_BLUR = 1.25;

// BEYOND PRETTY's rounded bevel: its width as a share of the words' height (â‰ˆ2 CSS px on a 1440 Ã— 900 screen),
// and its steepest slope, at the letter's edge (1 would be 45Â°).
const BEVEL_OF_HEIGHT = 0.0055;
const BEVEL_DEPTH = 0.5;
// Its light: a point above the page that follows the cursor (eased), resting above the screen's top left when
// there is no mouse (and always, with reduced motion). Screen 0..1, y up.
const LIGHT_REST = { x: -0.08, y: 1.15 };
const LIGHT_LIFT_VH = 0.4;   // height above the page: lower makes the edges catch it more sharply
const LIGHT_EASE = 5;        // 1/s

const vert = /* glsl */`
  uniform vec2 uYToScreen;       // canvas y (0 top) â†’ screen y: scale, offset (see canvasBox)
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
  uniform float uBottomH;        // the scene's bottom blur band (OverlayEffects.js BOTTOM_BLUR)
  uniform sampler2D tDepth;      // the scene's depth (RGBADepthPacking)
  uniform vec2 uDepthTexel;      // 1 / its size
  uniform float uNear, uFar, uTextDist;
  uniform float uInk;
  uniform vec3 uInkColor;
  uniform float uBevel;          // bevel width in texture px (0: flat)
  uniform float uBevelDepth;     // its steepest slope (at the letter's edge)
  uniform vec2 uLightPos;        // the chamfer's light, in screen 0..1 (y up)
  uniform vec2 uViewPx;          // the canvas in CSS px
  uniform float uLightLift;      // the light's height above the page, CSS px
  uniform float uLayer;          // 1: drawing the layer the glass hair sees (nothing covers the words, no bevel)
  uniform float uSmall;          // 1: small type (the tagline)
  uniform float uSilver;         // 1: silver letters (section 2's iridescent light), 0: the page's own colours
  uniform float uIridTime;
  ${IRID_LIGHT_GLSL}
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
  vec4 textSample(vec2 tuv, out float rPx) {
    float t = 1.0 - smoothstep(uBlurTo, uBlurFrom, vYTop);
    rPx = uBlurMaxPx * pow(t, 1.6);
    vec4 sharp = texture2D(map, tuv) * inside(tuv);
    vec4 result = sharp;
    // Below a pixel or so of blur the sharp image is used, handing over to the blurred one smoothly: a hard
    // switch from one to the other showed as a thin line across the words.
    if (rPx > 0.2) {
      float rTex = rPx * uTexPx;
      float lod = log2(max(rTex * 0.3, 1.0));
      float rot = hash12(gl_FragCoord.xy) * 6.2831853;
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
  // so the edge of a strand is soft, not stepped at the depth target's resolution â€” and wider toward the bottom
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
  // The bevel (BEYOND PRETTY): each letter's edge is rounded over uBevel texture px, lit by a point light above
  // the page (uLightPos, which follows the cursor). The slope's direction is the way into the letter, measured
  // from what the canvas shows now, so a stroke still being drawn is rounded along its growing end.
  // Read from level 0: the mips may lag the drawing (see update()).
  float alphaAt(vec2 q) { return TEXT_TEX_LOD(map, q, 0.0).a * inside(q); }
  // Eight directions, evenly round (the diagonals matter: an inside corner, like the N's acute notches, is only
  // seen by them).
  const float D = 0.70710678;
  vec2 dirAt(int i) {
    if (i == 0) return vec2(1.0, 0.0); if (i == 1) return vec2(D, D); if (i == 2) return vec2(0.0, 1.0);
    if (i == 3) return vec2(-D, D); if (i == 4) return vec2(-1.0, 0.0); if (i == 5) return vec2(-D, -D);
    if (i == 6) return vec2(0.0, -1.0); return vec2(D, -D);
  }
  // Foil letters: the colours of the lights round the head in their order, aqua, blue, violet, rose and a little coral,
  // left to right and leaning within each letter, so a letter is never one colour; they drift a little with the moving
  // light and the time. Kept at a middle brightness, so the head in front of them leads. A cool sheen crosses them slowly,
  // and light is caught in their rounded edges (bevelShade). Flat type (EYE CANDY) has no edges to catch it: it is paler.
  // (Tried before: a chrome horizon across them, light above and dark below, and bright silver, which both pulled the eye
  // off the head; dark steel, which looked plain grey.)
  vec3 silverLetters(vec2 tuv) {
    float s = vScreen.x + 0.34 * (tuv.y - 0.5) + 0.10 * uIridLight.x + 0.05 * sin(0.23 * uIridTime)
      + 0.07 * sin(11.0 * vScreen.x - 3.0 * tuv.y + 0.4 * uIridTime) + 0.2 * uIridShift;
    vec3 c = mix(vec3(0.08, 0.82, 0.82), vec3(0.12, 0.70, 1.00), smoothstep(-0.15, 0.08, s));
    c = mix(mix(c, vec3(0.18, 0.46, 1.00), smoothstep(0.08, 0.32, s)), vec3(0.56, 0.32, 1.00), smoothstep(0.30, 0.55, s));
    c = mix(mix(c, vec3(1.00, 0.32, 0.70), smoothstep(0.55, 0.78, s)), vec3(1.00, 0.54, 0.50), smoothstep(0.84, 1.10, s));
    c *= (uBevel > 0.0 ? 0.62 : 0.85) * (0.86 + 0.28 * tuv.y);
    float w = fract(1.15 * vScreen.x + 0.16 * tuv.y - 0.6 * uIridLight.x + 0.02 * uIridTime + 0.4 * uIridShift) - 0.5;
    vec3 q = (w + 0.040 * vec3(1.0, 0.0, -1.0)) / 0.060;
    return c + 0.26 * exp(-q * q) * (0.30 + c);
  }
  vec3 bevelShade(vec2 tuv, vec3 c, float amount) {
    vec2 px = uBevel / uTexSize; // the bevel's width, in uv
    // The slope is the gradient of the letter's coverage smoothed by a soft kernel (three rings, weighted toward
    // the middle), so it rounds over smoothly, has no steps, and turns smoothly round corners. Outer ring first:
    // if all of it is inside a letter, this pixel is on the flat face (most of a letter's pixels stop there).
    vec2 g = vec2(0.0);
    float outer = 0.0;
    for (int i = 0; i < 8; i++) { vec2 d = dirAt(i); float a = alphaAt(tuv + d * px); outer += a; g += d * a * 0.35; }
    if (outer > 7.99) return c;
    for (int i = 0; i < 8; i++) {
      vec2 d = dirAt(i);
      g += d * (alphaAt(tuv + d * px * 0.34) + alphaAt(tuv + d * px * 0.67) * 0.7);
    }
    // 1 on a straight edge (half the taps out), 0 a bevel's width in. Where edges meet (an inside corner, a
    // narrow notch) they add up: capped, so the corner rounds over at the same steepness as its edges.
    float m = min(1.0, length(g) / (2.41421356 * (1.0 + 0.7 + 0.35)));
    if (m < 0.002) return c;
    // Rounded: steepest at the letter's edge, easing level into its face (no crease).
    float slope = m * m * (3.0 - 2.0 * m) * uBevelDepth;
    vec3 n = normalize(vec3(-normalize(g) * slope, 1.0));
    vec3 L = normalize(vec3((uLightPos - vScreen) * uViewPx, uLightLift));
    float diffuse = dot(n, L) - L.z; // brighter or darker than the flat face
    float shine = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 18.0) * slope;
    c *= 1.0 + diffuse * 0.9 * amount;
    c += shine * amount * 2.0 * mix(mix(c, vec3(1.0), 0.65), 0.35 + 0.9 * iridArc(0.2 + 0.8 * m), 0.5 * uSilver);
    if (uSilver > 0.001) { // the light in the steel's edges: the sweater's colours, blue to the left, then violet, then rose
      float lit = 0.22 + 0.78 * max(dot(normalize(n.xy + 1e-5), normalize(L.xy + 1e-5)), 0.0);
      c += uSilver * amount * m * lit * mix(mix(vec3(0.30, 0.66, 1.0), vec3(0.66, 0.50, 1.0), smoothstep(0.05, 0.5, vScreen.x)), vec3(1.0, 0.42, 0.66), smoothstep(0.5, 0.95, vScreen.x));
    }
    return c;
  }
  void main() {
    vec2 tuv = (vUv - uPadUv) / (1.0 - 2.0 * uPadUv); // the element's own 0..1
    float rPx;
    vec4 t = textSample(tuv, rPx);
    if (t.a < 0.004) discard;
    float a = t.a * uOpacity * (uLayer > 0.5 ? 1.0 : 1.0 - covered());
    if (a < 0.004) discard;
    // Light mode (main.js): the white words in a dark ink, their greys a little lighter than it.
    vec3 c = mix(t.rgb, uInkColor + (1.0 - dot(t.rgb, vec3(0.2126, 0.7152, 0.0722))) * 0.45 * vec3(1.0, 0.8, 0.82), uInk);
    if (uSilver > 0.001) c = mix(c, mix(silverLetters(tuv), vec3(1.0), max(uSmall, uLayer * 0.6)), uSilver);
    // The chamfer fades as the words blur away, and softens on light mode's ink.
    float bevel = (1.0 - smoothstep(0.2, 1.2, rPx)) * (1.0 - 0.5 * uInk);
    if (uLayer < 0.5 && uBevel > 0.0 && bevel > 0.0) c = bevelShade(tuv, c, bevel);
    gl_FragColor = vec4(c, a);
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

function drawMask(mctx, svg, mask, reveal = null) {
  for (const n of mask.children) {
    if (reveal === null && n.style && n.style.visibility === 'hidden') continue;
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
        mctx.lineDashOffset = reveal !== null && dash.length ? dash[0] * (1 - reveal) : parseFloat(n.style.strokeDashoffset || n.getAttribute('stroke-dashoffset') || '0') || 0;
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

/** Draws an SVG with its masked content onto a canvas of w × h px (color: its currentColor; reveal: how much of its strokes, 0..1, else as they stand). */
function drawSvg(svg, canvas, scratch, color, reveal = null) {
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
    drawMask(mctx, svg, mask, reveal);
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
    tDepth: { value: null }, uDepthTexel: { value: new THREE.Vector2(1, 1) },
    uNear: { value: camera.near }, uFar: { value: camera.far }, uTextDist: { value: camera.position.z - textZ },
    uBottomH: { value: BOTTOM_BLUR.height },
    uYToScreen: { value: new THREE.Vector2(1, 0) },
    uInk: { value: 0 }, uInkColor: { value: new THREE.Color(0x3A2A2D) },
    uLightPos: { value: new THREE.Vector2(LIGHT_REST.x, LIGHT_REST.y) }, uViewPx: { value: new THREE.Vector2(1, 1) },
    uLightLift: { value: 300 }, uBevelDepth: { value: BEVEL_DEPTH },
    uLayer: { value: 0 },
    uSilver: { value: 0 },
    uIridTime: iridUniforms.uIridTime, uIridShift: iridUniforms.uIridShift, uIridLight: iridUniforms.uIridLight,
  };
  const scratch = [document.createElement('canvas'), document.createElement('canvas')];

  const items = [
    { key: 'eye', find: () => document.querySelector('.section-heading-eyecandy .eyecandy-svg'), kind: 'svg' },
    { key: 'beyond', find: () => document.querySelector('#beyond-pretty-container .bp-layer--sharp .beyond-svg'), kind: 'svg', bevel: true, opacityFrom: () => document.getElementById('beyond-pretty-container') },
    { key: 'pretty', find: () => document.querySelector('#beyond-pretty-container .bp-layer--sharp .pretty-svg'), kind: 'svg', bevel: true, opacityFrom: () => document.getElementById('beyond-pretty-container') },
    { key: 'tagline', find: () => document.querySelector('.content-section[data-section="2"] .section-tagline'), kind: 'text', opacityFrom: (el) => el },
  ].map((it) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearMipmapLinearFilter; // mips: the blur samples a smoother level
    tex.generateMipmaps = true;
    const own = { map: { value: tex }, uTexPx: { value: 1 }, uTexSize: { value: new THREE.Vector2(2, 2) }, uPadUv: { value: new THREE.Vector2(0, 0) }, uBevel: { value: 0 }, uSmall: { value: it.kind === 'text' ? 1 : 0 } };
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
   * Screen rect (CSS px), padded by pad px all round â†’ the plane's place in front of the camera. Mapped into the
   * canvas's own box (box), not the window: on portrait phones the canvas is taller than the screen (main.js
   * handleResize) and keeps its size while the browser's toolbars come and go, so the window's height (which changes
   * as they do, mid-scroll) put the words too low, stretched them, and made them jump as the toolbar moved.
   */
  const place = (it, r, pad, box, grow = 1) => {
    const cx = (r.left + r.width / 2 - box.left) / box.width, cy = (r.top + r.height / 2 - box.top) / box.height;
    v.set(cx * 2 - 1, 1 - cy * 2, 0).unproject(camera);
    it.mesh.position.set(v.x, v.y, textZ);
    const worldW = (camera.right - camera.left) / camera.zoom, worldH = (camera.top - camera.bottom) / camera.zoom;
    it.mesh.scale.set(((r.width + 2 * pad) / box.width) * worldW * grow, ((r.height + 2 * pad) / box.height) * worldH * grow, 1);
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
  const updateBand = () => {
    const key = `${window.innerWidth}x${window.innerHeight}|${document.fonts?.status}|${reduceMotion()}`;
    const now = performance.now();
    if (key === bandKey && now - bandAt < 1000) return;
    bandAt = now;
    const heading = document.querySelector('.content-section[data-section="2"] .section-heading-eyecandy');
    const section = heading?.closest('.content-section');
    if (!heading || !section) return;
    const restTop = (topOf(heading) - topOf(section)) / window.innerHeight;
    const from = Math.min(BLUR_FROM, restTop - 0.02);
    shared.uBlurFrom.value = from;
    shared.uBlurTo.value = Math.min(BLUR_TO, from - BLUR_MIN_SPAN);
    shared.uBlurMaxPx.value = reduceMotion() ? 0 : BLUR_MAX_VH * window.innerHeight;
    bandKey = key;
  };

  // The chamfer's light follows the mouse (not touch: a tap would fling it about).
  let pointer = null, lightAt = 0;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) pointer = null; });
  const updateLight = (box) => {
    const now = performance.now();
    const dt = lightAt ? Math.min(0.1, (now - lightAt) / 1000) : 1;
    lightAt = now;
    let tx = LIGHT_REST.x, ty = LIGHT_REST.y;
    if (pointer && !reduceMotion()) {
      tx = (pointer.x - box.left) / box.width;
      ty = 1 - (pointer.y - box.top) / box.height;
    }
    const lp = shared.uLightPos.value;
    const k = 1 - Math.exp(-dt * LIGHT_EASE);
    lp.set(lp.x + (tx - lp.x) * k, lp.y + (ty - lp.y) * k);
    shared.uViewPx.value.set(box.width, box.height);
    shared.uLightLift.value = LIGHT_LIFT_VH * window.innerHeight;
  };

  // Away from the words nothing is measured: `far` is how much further the page can scroll, from where it was when they
  // were last looked at, before any of them comes near. (Looked at again every half second all the same, as the page's
  // layout may have changed.)
  const far = { at: -1, y: 0, room: 0, h: 0 };
  const pageY = () => (window.smoothScroll ? window.smoothScroll.scrollCurrent : window.scrollY) || 0;

  /** Per frame, before the composer renders. */
  function update() {
    if (!enabled) { layerOn = false; return; }
    const y = pageY(), now = performance.now();
    if (far.at >= 0 && now - far.at < 500 && far.h === window.innerHeight && Math.abs(y - far.y) < far.room) {
      pass.enabled = false;
      renderLayer(false);
      return;
    }
    far.at = -1;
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
    updateLight(box);
    const pr = Math.min(2, renderer.getPixelRatio());
    let any = false, room = Infinity;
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
      room = Math.min(room, r.width > 0 ? Math.max(-H - r.bottom, r.top - H * 2.5) : 0);
      if (!onScreen && !near) continue;
      if (onScreen) any = true;
      place(it, r, Math.ceil(shared.uBlurMaxPx.value * PAD_OF_BLUR), box);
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
        it.own.uBevel.value = it.bevel ? BEVEL_OF_HEIGHT * ch : 0;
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
    if (room > 0 && Number.isFinite(room)) { far.at = now; far.y = y; far.room = room; far.h = H; }
    // Nothing on screen: skip the pass.
    pass.enabled = any;
    renderLayer(any);
  }

  // The words alone (nothing covering them), in a layer the size of the picture (LAYER_SCALE), for the glass hair to see
  // through (iridescence.js iridThroughGlass). Drawn before the scene, only while some of the hair is glass and the
  // words are on screen.
  let layerRT = null, layerOn = false;
  const _size = new THREE.Vector2(), _clear = new THREE.Color();
  function renderLayer(any) {
    layerOn = false;
    if (!any || iridUniforms.uIridOn.value < 0.5) return;
    renderer.getDrawingBufferSize(_size);
    const w = Math.max(2, Math.round(_size.x * LAYER_SCALE)), h = Math.max(2, Math.round(_size.y * LAYER_SCALE));
    if (!layerRT) layerRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, stencilBuffer: false });
    else if (layerRT.width !== w || layerRT.height !== h) layerRT.setSize(w, h);
    const oldTarget = renderer.getRenderTarget(), oldAlpha = renderer.getClearAlpha(), oldAuto = renderer.autoClear;
    renderer.getClearColor(_clear);
    shared.uLayer.value = 1;
    renderer.setRenderTarget(layerRT);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    renderer.clear(true, false, false);
    renderer.render(textScene, camera);
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(_clear, oldAlpha);
    renderer.autoClear = oldAuto;
    shared.uLayer.value = 0;
    layerOn = true;
  }

  /**
   * Under the loading screen (main.js): compiles the planes' shader, and draws the words once, half written, on a canvas
   * of no use after, so the browser has made what it draws them with. (The first masked stroke of EYE CANDY held the
   * first scroll to section 2 for a tenth of a second.)
   */
  function prewarm() {
    try {
      renderer.compile(textScene, camera);
      const canvas = document.createElement('canvas');
      const tex = new THREE.CanvasTexture(canvas);
      const pr = Math.min(2, renderer.getPixelRatio());
      for (const it of items) {
        const el = it.find(), r = el && el.getBoundingClientRect();
        if (!r || !(r.width > 0)) continue;
        canvas.width = Math.max(2, Math.round(r.width * pr)); canvas.height = Math.max(2, Math.round(r.height * pr));
        if (it.kind === 'svg') drawSvg(el, canvas, scratch, '#fff', 0.5);
        else drawText(el, canvas, pr);
        tex.dispose();
        tex.needsUpdate = true;
        renderer.initTexture(tex); // (drawn when it is needed: now)
      }
      tex.dispose();
    } catch {}
  }

  /** Where the text stands in depth (world z): what of the head is in front of it. */
  function setDepth(z) {
    textZ = z;
    shared.uTextDist.value = camera.position.z - z;
  }

  /** How the words look (main.js): silver 0..1 (else the page's own colours), ink 0..1 (a light room's dark ink). */
  function setLook({ ink = 0, silver = 0 }) { shared.uInk.value = ink; shared.uSilver.value = silver; }

  return {
    pass, setEnabled, update, setDepth, prewarm, setLook,
    /** The words' layer for the glass hair (null until first drawn), and whether it holds them this frame. */
    get layerTexture() { return layerRT ? layerRT.texture : null; },
    get layerOn() { return layerOn; },
    /** Where the words stand in depth (world z). */
    get depth() { return textZ; },
  };
}
