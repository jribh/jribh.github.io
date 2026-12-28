// EYE CANDY, BEYOND PRETTY and the tagline are drawn into the 3D scene's picture, behind the head and all its
// hair (textZ). They're drawn in a pass of their own after the glass (and
// before the grain), so the reeds and their frost never touch them â€” nor smear them into the reeds around them
// â€” and the scene's colour grade leaves their colours as designed. What covers them is decided against the
// scene's depth (the target main.js renders for the glass), as if they stood at textZ. As they near the top of
// the screen they blur away progressively. BEYOND PRETTY's letters have rounded edges, lit by a light that
// follows the cursor (bevelShade).
//
// The page's own elements (sectionTwoWords.js) are only made invisible. Each frame this lays the planes where they are on
// screen; their drawings are copied onto canvases (wordsCanvas.js) once, and again when their size or the
// fonts change. If this never runs (no WebGL), the page's own text stays visible.
//
// EYE CANDY and BEYOND PRETTY come in with the scroll as a white-hot line that swells and cools (moltenWords.js): all of it in the
// shader, from the page's place, so nothing is drawn again for it, and it is off once they are whole.
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { BOTTOM_BLUR, REED_BEND_GLSL, glassReeds } from './effects/OverlayEffects.js';
import { iridUniforms, IRID_COVER_GLSL } from './iridescence.js';
import { drawSvg, drawText } from './wordsCanvas.js';
import { MOLTEN_GLSL, PENS, REACH, follow, moltenPlace, moltenProgress, penSegments, wordsZoom, strokeField } from './moltenWords.js';
import { pageLayout } from './scrollScore.js';
import { COVER } from './layout.js';

// Where the text stands in depth (the camera is at z 200, the background plane at z -80): behind the head and all its
// hair, in front of the room. The glass hair sees the words through a layer of their own (LAYER_SCALE of the
// picture's size) and bends them (iridescence.js, iridThroughGlass).
let textZ = -50;
const LAYER_SCALE = 0.5;
const FIELD_SCALE = { eye: 0.07, beyond: 0.5, pretty: 0.5 }; // the pen lines' fields: px per unit of the words' drawings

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
  uniform float uInk;            // light mode's share: ink wherever the pale room is behind the words (not the sun: onSun)
  uniform vec3 uInkColor;
  uniform vec4 uReed;            // the glass's reeds, which break the sun's edge (OverlayEffects.js, glassReeds)
  uniform vec2 uReedClear;
  uniform float uBevel;          // bevel width in texture px (0: flat)
  uniform float uBevelDepth;     // its steepest slope (at the letter's edge)
  uniform vec2 uLightPos;        // the chamfer's light, in screen 0..1 (y up)
  uniform vec2 uViewPx;          // the canvas in CSS px
  uniform float uLightLift;      // the light's height above the page, CSS px
  uniform float uLayer;          // 1: drawing the layer the glass hair sees (nothing covers the words, no bevel)
  uniform float uSmall;          // 1: small type (the tagline)
  uniform float uWhite;          // 1: the red room's warm white, 0: the page's own colours
  uniform float uMolten;         // how far the words have come in (moltenWords.js), 0..1; 1: whole
  uniform sampler2D uField;      // their pen lines
  uniform vec4 uFieldAt;         // where the word lies in it: scale, offset
  uniform vec3 uPen;             // half a stroke, a pixel of the picture (css px), the time
  varying vec2 vUv;
  varying float vYTop;
  varying vec2 vScreen;
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  #if __VERSION__ >= 300
    #define TEXT_TEX_LOD(s, p, l) textureLod(s, p, l)
  #else
    #define TEXT_TEX_LOD(s, p, l) texture2D(s, p)
  #endif
  ${IRID_COVER_GLSL}
  ${REED_BEND_GLSL}
  // How much of what is behind this point is section 2's sun, 0..1, by its edge as the glass shows it: every reed looks a
  // little to the side, so the edge goes in steps, and the words change colour along the same ones.
  float onSun() {
    if (uIridOn < 0.5) return 0.0;
    if (uIridOn > 1.5) return 1.0;
    float x = vScreen.x - 0.5;
    float whole = clamp((abs(x) - uReedClear.x) / max(uReedClear.y - uReedClear.x, 0.001), 0.0, 1.0);
    x += uReed.y * mix(whole, 1.0, x < 0.0 ? uReed.z : uReed.w) * bend(fract(x / uReed.x) * 2.0 - 1.0);
    float d = length(vec2(x * uIridRes.x / max(uIridRes.y, 1.0), vScreen.y) - uIridZone.xy) - uIridZone.z;
    vec3 edge = vec3(0.0);
    return iridCoverOf(vec2(x + 0.5, vScreen.y) * uIridRes, 0.0, 1.0 - smoothstep(-0.004, 0.004, d), edge);
  }
  vec4 texel(vec4 c) { return c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0); } // (the texture's colours are multiplied by their alpha)
  float inside(vec2 p) { return step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0); }
  vec4 textSample(vec2 tuv, out float rPx) {
    float t = 1.0 - smoothstep(uBlurTo, uBlurFrom, vYTop);
    rPx = uBlurMaxPx * pow(t, 1.6);
    // Level 0, never the mips: they lag the drawing while the words build (see update()), and the half-size layer the glass
    // hair sees would read level 1, so the words were missing in the hair until the page had all but come to rest.
    vec4 sharp = texel(TEXT_TEX_LOD(map, tuv, 0.0)) * inside(tuv);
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
        acc += TEXT_TEX_LOD(map, q, lod) * inside(q);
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
  // from what the canvas shows now, at level 0.
  float alphaAt(vec2 q) { return TEXT_TEX_LOD(map, q, 0.0).a * inside(q); }
  // Eight directions, evenly round (the diagonals matter: an inside corner, like the N's acute notches, is only
  // seen by them).
  const float D = 0.70710678;
  vec2 dirAt(int i) {
    if (i == 0) return vec2(1.0, 0.0); if (i == 1) return vec2(D, D); if (i == 2) return vec2(0.0, 1.0);
    if (i == 3) return vec2(-D, D); if (i == 4) return vec2(-1.0, 0.0); if (i == 5) return vec2(-D, -D);
    if (i == 6) return vec2(0.0, -1.0); return vec2(D, -D);
  }
  // On the red: one warm white, a little deeper toward the letters' feet, with the lamps' light caught in their rounded
  // edges (bevelShade).
  vec3 whiteLetters(vec2 tuv) {
    return mix(vec3(0.96, 0.84, 0.76), vec3(1.00, 0.95, 0.90), smoothstep(0.0, 0.9, tuv.y));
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
    c += shine * amount * 2.0 * mix(c, vec3(1.0), 0.65);
    return c;
  }
  ${MOLTEN_GLSL}
  void main() {
    vec2 tuv = (vUv - uPadUv) / (1.0 - 2.0 * uPadUv); // the element's own 0..1
    float rPx;
    // Still on their way in: first whether there is anything here at all, before anything is looked up.
    vec4 field = vec4(0.0), hot = vec4(0.0);
    bool melting = uMolten < 1.0;
    if (melting) {
      vec2 at = tuv * uFieldAt.xy + uFieldAt.zw;
      if (inside(at) < 0.5) discard;
      field = TEXT_TEX_LOD(uField, at, 0.0);
      if (moltenNone(field, uMolten)) discard;
      melting = !moltenCold(field, uMolten);
    }
    vec4 t = textSample(tuv, rPx);
    if (!melting && t.a < 0.004) discard;
    float ink = uInk < 0.001 ? 0.0 : uInk * (1.0 - (uLayer > 0.5 ? uWhite : onSun())), done = 1.0;
    if (melting) {
      hot = molten(field, uMolten, uPen.x, uPen.y + 1.6 * rPx, vec2(tuv.x, 1.0 - tuv.y) * uTexSize / (uTexPx * uPen.x), uPen.z, t.a, whiteLetters(tuv), ink, done);
      t.a = hot.a;
    }
    if (t.a < 0.004) discard;
    float a = t.a * uOpacity * (uLayer > 0.5 ? 1.0 : 1.0 - covered());
    if (a < 0.004) discard;
    // Light mode's ink, point by point: the sun covers only part of the screen as it comes and goes, and white words over
    // the pale room beside it couldn't be read. (The hair's glass is inside the sun, so its layer goes by the look alone.)
    float white = uWhite * (1.0 - ink);
    a = mix(a, min(1.0, a * 1.7), uSmall * max(white, ink)); // (the tagline's grey is too faint on red, and on the pale room)
    // The white words in a dark ink, their greys a little lighter than it.
    vec3 c = mix(t.rgb, uInkColor + (1.0 - dot(t.rgb, vec3(0.2126, 0.7152, 0.0722))) * 0.45 * vec3(1.0, 0.8, 0.82), ink);
    if (white > 0.001) c = mix(c, mix(whiteLetters(tuv), vec3(1.0), max(uSmall, uLayer * 0.6)), white);
    if (melting) c = mix(hot.rgb, c, done);
    // The chamfer sets as the words cool, fades as they blur away, and softens on light mode's ink.
    float bevel = done * (1.0 - smoothstep(0.2, 1.2, rPx)) * (1.0 - 0.5 * ink);
    if (uLayer < 0.5 && uBevel > 0.0 && bevel > 0.0) c = bevelShade(tuv, c, bevel);
    gl_FragColor = vec4(c, a);
  }
`;

// ---------------- The planes ----------------

/**
 * @param {object} o
 * @param {THREE.OrthographicCamera} o.camera     the scene's camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => (THREE.WebGLRenderTarget|null)} o.getDepthTarget  the scene's depth (main.js)
 * @param {() => (object|null)} o.getGlass  the fluted glass (OverlayEffects.js), which these are drawn over
 * @returns {{ pass: RenderPass, setEnabled(on: boolean): void, update(): void, setDepth(z: number): void }}
 */
export function createSceneText({ camera, renderer, getDepthTarget, getGlass }) {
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
    uWhite: { value: 0 },
    uReed: { value: new THREE.Vector4(1, 0, 0, 0) }, uReedClear: { value: new THREE.Vector2(0, 1) },
  };
  // Where the sun is (iridescence.js), the very uniforms the room is drawn by.
  for (const key of ['uIridOn', 'uIridZone', 'uIridPick', 'uIridTurn', 'uIridTime', 'uIridRes', 'uDawn']) shared[key] = iridUniforms[key];

  const items = [
    { key: 'eye', find: () => document.querySelector('.section-heading-eyecandy .eyecandy-svg'), kind: 'svg' },
    { key: 'beyond', find: () => document.querySelector('#beyond-pretty-container .bp-layer--sharp .beyond-svg'), kind: 'svg', bevel: true },
    { key: 'pretty', find: () => document.querySelector('#beyond-pretty-container .bp-layer--sharp .pretty-svg'), kind: 'svg', bevel: true },
    { key: 'tagline', find: () => document.querySelector('.content-section[data-section="2"] .section-tagline'), kind: 'text', opacityFrom: (el) => el },
  ].map((it) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.premultiplyAlpha = true; // as the canvas has it: undoing it costs a quarter of the copy (the shader does, texel())
    tex.minFilter = THREE.LinearMipmapLinearFilter; // mips: the blur samples a smoother level
    tex.generateMipmaps = true;
    const own = { map: { value: tex }, uTexPx: { value: 1 }, uTexSize: { value: new THREE.Vector2(2, 2) }, uPadUv: { value: new THREE.Vector2(0, 0) }, uBevel: { value: 0 }, uSmall: { value: it.kind === 'text' ? 1 : 0 },
      uMolten: { value: 1 }, uField: { value: null }, uFieldAt: { value: new THREE.Vector4(1, 1, 0, 0) }, uPen: { value: new THREE.Vector3(10, 1, 0) } };
    const uniforms = { ...shared, ...own, uOpacity: { value: 1 } };
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const mesh = new THREE.Mesh(quad, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    textScene.add(mesh);
    return { ...it, el: null, canvas, tex, own, mesh, sig: '', size: '', color: '', mipsStale: false };
  });

  let enabled = false;
  const v = new THREE.Vector3(), _size = new THREE.Vector2();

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

  // The words' way in (moltenWords.js).
  const moltenItems = items.filter((it) => PENS[it.key]);
  let moltenAt = -1, movedAt = 0; // (moltenPlace)
  /** The pen lines' field of a word, on a texture with room round it for the glow: made while the page loads, and on the graphics chip
   *  at once (sent there as the words come in, it would hold the scroll). Until it is there the words are simply whole. */
  async function fieldFor(it) {
    const { w, h, half } = PENS[it.key], k = FIELD_SCALE[it.key], M = Math.ceil(REACH * half * k), W = Math.round(w * k) + 2 * M, H = Math.round(h * k) + 2 * M;
    const tex = new THREE.DataTexture(await strokeField(W, H, [penSegments(it.key, { x: M, y: M, scale: k })]), W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    renderer.initTexture(tex);
    it.own.uField.value = tex;
    it.own.uFieldAt.value.set(w * k / W, h * k / H, M / W, M / H);
  }
  (async () => { for (const it of moltenItems) await fieldFor(it); })();
  /** How far section 2 has come up the screen (moltenWords.js). */
  const sectionAt = (y) => 1 + (y - (pageLayout().pageTop[1] || 0)) / Math.max(1, window.innerHeight);
  function updateMolten(y, now) {
    const s = sectionAt(y);
    const to = moltenPlace(reduceMotion() ? 9 : s, COVER.matches), gap = (now - movedAt) / 1000;
    movedAt = now;
    if (moltenAt < 0 || gap > 0.5) moltenAt = to; // (a jump, or the words were away)
    moltenAt = follow(moltenAt, to, gap);
    for (const it of moltenItems) it.own.uMolten.value = it.own.uField.value ? moltenProgress(it.key, moltenAt, COVER.matches) : 1;
  }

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
    if (shared.uInk.value > 0 && iridUniforms.uIridOn.value === 1) glassReeds(getGlass(), shared.uReed.value, shared.uReedClear.value);
    const pr = Math.min(2, renderer.getPixelRatio());
    let any = false, room = Infinity;
    updateMolten(y, now);
    // The words' slow zoom, as one group: about the middle of the screen and of BEYOND PRETTY.
    const zoom = reduceMotion() ? 1 : wordsZoom(sectionAt(y), COVER.matches), midX = box.left + box.width / 2;
    const big = items[1].el?.isConnected ? items[1].el.getBoundingClientRect() : null, midY = big ? big.top + big.height / 2 : 0;
    for (const it of items) {
      if (!it.el || !it.el.isConnected) it.el = it.find();
      const el = it.el;
      if (!el) continue;
      const laid = el.getBoundingClientRect();
      const r = !big || zoom === 1 ? laid : new DOMRect(midX + (laid.left - midX) * zoom, midY + (laid.top - midY) * zoom, laid.width * zoom, laid.height * zoom);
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
      if (PENS[it.key]) it.own.uPen.value.set(PENS[it.key].half / PENS[it.key].w * r.width, box.width / Math.max(1, renderer.getDrawingBufferSize(_size).x), (now / 1000) % 1000);
      // Redraw only when what it shows has changed: its size, or the tagline's inline style. A change made after this
      // frame's update is picked up on the next.
      const cw = Math.max(2, Math.round(laid.width * pr)), ch = Math.max(2, Math.round(laid.height * pr)); // (as laid out: the zoom doesn't draw them again)
      it.own.uTexPx.value = cw / Math.max(1, r.width);
      const drawn = it.kind === 'text' ? `${el.style.filter}|${document.fonts?.status}` : ''; // (not its place and opacity, which its reveal moves: the plane has those)
      const sig = `${cw}x${ch}|${drawn}`;
      // Mipmaps (which the blur reads) are only rebuilt where the blur can reach: near the top band. While the
      // tagline comes in lower down, each redraw uploads the picture alone; the mips catch up, once, as it nears it.
      const nearBand = r.top < (shared.uBlurFrom.value + 0.15) * H;
      if (sig === it.sig) {
        if (it.mipsStale && nearBand) { it.tex.generateMipmaps = true; it.tex.needsUpdate = true; it.mipsStale = false; }
        continue;
      }
      const size = `${cw}x${ch}`;
      it.sig = sig;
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
        it.own.uBevel.value = it.bevel ? BEVEL_OF_HEIGHT * ch : 0;
      }
      if (it.kind === 'svg') drawSvg(el, it.canvas, it.color);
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
  // words are on screen, and only when they have changed since: at rest the last drawing stands.
  let layerRT = null, layerOn = false;
  const _clear = new THREE.Color();
  const drawnAs = []; // everything the layer's drawing depends on, as it was last drawn
  function layerStands(w, h) {
    let i = 0, same = true;
    const is = (x) => { if (drawnAs[i] !== x) { drawnAs[i] = x; same = false; } i++; };
    is(w); is(h); is(renderer.properties.get(layerRT).__webglFramebuffer); // (made anew after a lost context)
    is(camera.left); is(camera.right); is(camera.top); is(camera.bottom); is(camera.zoom); is(camera.position.x); is(camera.position.y);
    is(shared.uWhite.value); is(shared.uInk.value); is(shared.uBlurFrom.value); is(shared.uBlurTo.value); is(shared.uBlurMaxPx.value);
    is(shared.uYToScreen.value.x); is(shared.uYToScreen.value.y);
    for (const { mesh, tex, own } of items) {
      is(own.uMolten.value); if (own.uMolten.value < 1) is(Math.floor(own.uPen.value.z * 8)); // (it flows while the page stands, too, but slowly: eight drawings a second do)
      is(mesh.visible); is(mesh.material.uniforms.uOpacity.value); is(tex.version);
      is(mesh.position.x); is(mesh.position.y); is(mesh.scale.x); is(mesh.scale.y);
    }
    return same;
  }
  function renderLayer(any) {
    layerOn = false;
    if (!any || iridUniforms.uIridOn.value < 0.5) return;
    renderer.getDrawingBufferSize(_size);
    const w = Math.max(2, Math.round(_size.x * LAYER_SCALE)), h = Math.max(2, Math.round(_size.y * LAYER_SCALE));
    if (!layerRT) { // (with mips: the head and the sweater mirror the words, blurred)
      layerRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    }
    else if (layerRT.width !== w || layerRT.height !== h) layerRT.setSize(w, h);
    layerOn = true;
    if (layerStands(w, h)) return;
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
  }

  /**
   * Under the loading screen (main.js): compiles the planes' shader, and draws the words once on a canvas of no use
   * after, so the browser has made what it draws them with.
   * picture: the target they are drawn into. A Mac builds the shader again at its first real draw, for each kind of target,
   * which held the scroll where it began: 46 ms for the picture, 23 for the hair's layer.
   */
  function prewarm(picture) {
    try {
      renderer.compile(textScene, camera);
      const { mesh } = items[0], shown = mesh.visible, target = renderer.getRenderTarget(), auto = renderer.autoClear, on = iridUniforms.uIridOn.value;
      mesh.visible = true; renderer.autoClear = false; iridUniforms.uIridOn.value = 1;
      try {
        renderer.setRenderTarget(picture);
        renderer.render(textScene, camera);
        renderLayer(true);
      } finally {
        mesh.visible = shown; renderer.autoClear = auto; iridUniforms.uIridOn.value = on; layerOn = false;
        renderer.setRenderTarget(target);
      }
      const canvas = document.createElement('canvas');
      const tex = new THREE.CanvasTexture(canvas);
      tex.premultiplyAlpha = true; // (as the words' own: it is copied another way without)
      const pr = Math.min(2, renderer.getPixelRatio());
      for (const it of items) {
        const el = it.find(), r = el && el.getBoundingClientRect();
        if (!r || !(r.width > 0)) continue;
        canvas.width = Math.max(2, Math.round(r.width * pr)); canvas.height = Math.max(2, Math.round(r.height * pr));
        tex.dispose();
        // (Twice: once its copy has gone to the graphics chip, the browser draws on a canvas in another way.)
        for (let i = 0; i < 2; i++) {
          if (it.kind === 'svg') drawSvg(el, canvas, '#fff');
          else drawText(el, canvas, pr);
          tex.needsUpdate = true;
          renderer.initTexture(tex); // (drawn when it is needed: now)
        }
      }
      tex.dispose();
    } catch {}
  }

  /** Where the text stands in depth (world z): what of the head is in front of it. */
  function setDepth(z) {
    textZ = z;
    shared.uTextDist.value = camera.position.z - z;
  }

  /** How the words look (main.js): white 0..1, section 2's red room (else the page's own colours), ink 0..1 (light mode: a dark
   *  ink wherever its pale room, and not the red sun, is behind them). */
  function setLook({ ink = 0, white = 0 }) { shared.uInk.value = ink; shared.uWhite.value = white; }

  return {
    pass, setEnabled, update, setDepth, prewarm, setLook,
    /** The words' layer for the glass hair (null until first drawn), and whether it holds them this frame. */
    get layerTexture() { return layerRT ? layerRT.texture : null; },
    get layerOn() { return layerOn; },
    /** Where the words stand in depth (world z). */
    get depth() { return textZ; },
  };
}
