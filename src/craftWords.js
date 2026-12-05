// "What I craft" (section 4): the section's five lines, in the scene, coloured as BEYOND PRETTY is: those on the
// left in BEYOND's reds, those on the right in PRETTY's corals (beyondSvgAnim.js), each gradient running across its
// line the same way, top left to bottom right.
//
// Side by side (they flank the face: styles.css) they stand in the 3D scene itself, behind the head and behind the
// fluted glass (TEXT_Z_BEHIND): the head covers them where it overlaps, the reeds bend and frost them like the rest
// of what's behind the pane, and the scene's colour grade applies to them. They're stretched taller there
// (HEIGHT_STRETCH; the width stays as the page lays it out). They're left out of the depth pre-pass, so the glass
// still takes the background behind them for what it is.
// In one column (phones) they stand over the face, so they're drawn after the glass instead, in a pass of their own,
// in front of all of the head, at the page's own size.
//
// They scroll with the page, with no animation of their own, and blur progressively toward the screen's top and
// bottom edges: they come up out of a deep blur at the bottom, rest sharp, and dissolve into it again at the top.
// The page's copy keeps its place in the document, for screen readers and search, and its layout says where each
// line goes; it isn't shown (only once this runs: without WebGL the copy shows).
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';

// Where the words stand in depth (the camera is at z 200, the glass at about z 0, the background plane at z −80).
// Side by side: behind all of the head and its hair, and behind the glass, in front of the background. In one
// column they stand over the face, so in front of all of it.
const TEXT_Z_BEHIND = -60, TEXT_Z_OVER = 60;
// Side by side, the block is drawn this much taller than the page lays it out, about its own centre (the lines and
// the gaps between them alike); its width is unchanged.
const HEIGHT_STRETCH = 1.4;
const sideBySide = window.matchMedia('(min-width: 769px) and (min-aspect-ratio: 6/5)'); // styles.css, the same query
// The blur at the very edge, as a share of the screen's height, and how it grows toward it (a curve: it stays
// light for most of the band and opens up near the edge).
const BLUR_MAX_VH = 0.075;
const BLUR_CURVE = 1.45;
// Each band starts just beyond where the words rest (so they rest sharp), and is at least this deep.
const BAND_MIN = 0.22;

const vert = /* glsl */`
  uniform vec2 uYToScreen;        // canvas y (0 top) → screen y: scale, offset (the canvas can be taller: update)
  varying vec2 vUv;
  varying vec2 vScreen;
  varying float vYTop;            // 0 at the top of the screen, 1 at the bottom
  void main() {
    vUv = uv;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p;
    vScreen = p.xy / p.w * 0.5 + 0.5;
    vYTop = (1.0 - vScreen.y) * uYToScreen.x + uYToScreen.y;
  }
`;
const frag = /* glsl */`
  #include <packing>
  uniform sampler2D map;          // premultiplied
  uniform vec2 uTexSize;          // the texture covers the whole plane, the room around the words included
  uniform float uTexPx;           // texture px per CSS px
  uniform float uBlurMaxPx;
  uniform float uTopFrom;         // screen y (0 top, 1 bottom) where the top band starts...
  uniform float uBotFrom;         // ...and the bottom one
  uniform sampler2D tDepth;
  uniform vec2 uDepthTexel;
  uniform float uNear, uFar, uTextDist;
  uniform float uUseDepth;        // 1 over the face (after the glass); 0 in the scene, where the depth test does it
  varying vec2 vUv;
  varying vec2 vScreen;
  varying float vYTop;
  #if __VERSION__ >= 300
    #define TLOD(s, p, l) textureLod(s, p, l)
  #else
    #define TLOD(s, p, l) texture2D(s, p)
  #endif
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float inside(vec2 p) { return step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0); }
  // Blur: an average over a disc, on a golden-angle spiral turned per pixel, from a mip level that already smooths
  // the gaps between samples; premultiplied, so the edges don't darken. Below a pixel or so it hands over to the
  // sharp image smoothly.
  vec4 wordsAt(float yTop) {
    vec2 tuv = vUv;
    float t = max(1.0 - smoothstep(0.0, uTopFrom, yTop), smoothstep(uBotFrom, 1.0, yTop));
    float rPx = uBlurMaxPx * pow(t, ${BLUR_CURVE.toFixed(2)});
    vec4 sharp = texture2D(map, tuv) * inside(tuv);
    if (rPx < 0.2) return sharp;
    float rTex = rPx * uTexPx;
    float lod = log2(max(rTex * 0.28, 1.0));
    float rot = hash12(gl_FragCoord.xy) * 6.2831853;
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 28; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 28.0) * rTex;
      float a = fi * 2.39996323 + rot;
      vec2 q = tuv + vec2(cos(a), sin(a)) * r / uTexSize;
      acc += TLOD(map, q, lod) * inside(q);
    }
    return mix(sharp, acc / 28.0, smoothstep(0.2, 1.4, rPx));
  }
  float coveredAt(vec2 p) {
    float d = -orthographicDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, p)), uNear, uFar);
    return step(d, uTextDist - 0.5);
  }
  float covered() {
    vec2 o = uDepthTexel * 1.5;
    float c = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += coveredAt(vScreen + vec2(float(i), float(j)) * o);
    return c / 9.0;
  }
  void main() {
    vec4 c = wordsAt(vYTop);
    if (c.a < 0.003) discard;
    if (uUseDepth > 0.5) c *= 1.0 - covered();
    if (c.a < 0.003) discard;
    gl_FragColor = c;
  }
`;

const docTop = (n) => { let t = 0; for (; n; n = n.offsetParent) t += n.offsetTop || 0; return t; };

// BEYOND PRETTY's gradients (beyondSvgAnim.js): [first stop, last stop].
const BEYOND = ['#8A2118', '#D64A3E'];
const PRETTY = ['#F56A62', '#FFA2AB'];

/** One line, as the page styles it (font, tracking, alignment in its box); x, y: its box's top left. */
function drawLine(ctx, el, x, y) {
  const cs = getComputedStyle(el);
  const w = el.offsetWidth, h = el.offsetHeight;
  const size = parseFloat(cs.fontSize) || 16;
  // Anton has one weight; asked for more, a canvas would fall back to the next family. The page shows the regular.
  const anton = /anton/i.test(cs.fontFamily.split(',')[0]);
  ctx.font = `${cs.fontStyle} ${anton ? 400 : cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  let text = el.textContent.replace(/\s+/g, ' ').trim();
  if (cs.textTransform === 'uppercase') text = text.toUpperCase();
  const track = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
  // Letter by letter, so the tracking holds in every browser; kerning kept from the prefix widths.
  const chars = [...text];
  let prefix = '';
  const xs = chars.map((c, i) => { const px = ctx.measureText(prefix).width + i * track; prefix += c; return px; });
  const width = ctx.measureText(prefix).width + (chars.length - 1) * track;
  const align = cs.textAlign;
  const x0 = align === 'center' ? (w - width) / 2 : align === 'right' || align === 'end' ? w - width : 0;
  const m = ctx.measureText('Hg');
  const asc = m.fontBoundingBoxAscent ?? size * 0.8, desc = m.fontBoundingBoxDescent ?? size * 0.2;
  const lh = cs.lineHeight === 'normal' ? size * 1.2 : parseFloat(cs.lineHeight);
  const base = (Math.min(h, lh) - asc - desc) / 2 + asc;
  // Across the line's ink, top left to bottom right, as BEYOND's and PRETTY's run across each word. Lines aligned
  // right stand left of the face (BEYOND); the rest, PRETTY.
  const cap = ctx.measureText('H').actualBoundingBoxAscent || size * 0.86;
  const stops = align === 'right' || align === 'end' ? BEYOND : PRETTY;
  const g = ctx.createLinearGradient(x + x0, y + base - cap, x + x0 + width, y + base);
  g.addColorStop(0, stops[0]);
  g.addColorStop(1, stops[1]);
  ctx.fillStyle = g;
  chars.forEach((c, i) => ctx.fillText(c, x + x0 + xs[i], y + base));
}

/**
 * @param {object} o
 * @param {THREE.OrthographicCamera} o.camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => (THREE.WebGLRenderTarget|null)} o.getDepthTarget  the scene's depth (main.js)
 * @param {() => number} o.getScroll
 * @param {THREE.Scene} o.scene  the 3D scene (side by side, the words stand in it)
 */
export function createCraftWords({ camera, renderer, getDepthTarget, getScroll, scene: mainScene }) {
  const scene = new THREE.Scene(); // one column: drawn after the glass
  const pass = new RenderPass(scene, camera);
  pass.clear = false;
  pass.enabled = false;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const tex = new THREE.CanvasTexture(canvas);
  tex.premultiplyAlpha = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; // the blur samples a smoother level
  const uniforms = {
    map: { value: tex }, uTexSize: { value: new THREE.Vector2(2, 2) },
    uTexPx: { value: 1 }, uBlurMaxPx: { value: 0 }, uTopFrom: { value: 0.25 }, uBotFrom: { value: 0.75 },
    uYToScreen: { value: new THREE.Vector2(1, 0) },
    tDepth: { value: null }, uDepthTexel: { value: new THREE.Vector2(1, 1) },
    uNear: { value: camera.near }, uFar: { value: camera.far }, uTextDist: { value: 0 },
    uUseDepth: { value: 1 },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms,
    transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // after the background plane, among the scene's transparent things
  mesh.visible = false;
  scene.add(mesh);
  const v = new THREE.Vector3();
  let sig = '', fontsIn = 0, pad = 0;
  let enabled = true; // perf triage (perfTriage.js)
  let h2El = null, lineEls = [];
  const reduceMotionMQ = matchMedia('(prefers-reduced-motion: reduce)');
  Promise.all([document.fonts?.load('400 100px Anton')]).then(() => { fontsIn++; }, () => {});

  // Drawn already stretched (stretch: HEIGHT_STRETCH or 1), so the taller letters stay sharp. The padding around
  // the words (room for the blur) isn't stretched.
  function redraw(h2, lines, blurPx, stretch) {
    const scale = Math.min(2, renderer.getPixelRatio());
    const r = h2.getBoundingClientRect();
    pad = Math.ceil(blurPx * 1.25);
    const w = r.width + 2 * pad, h = r.height * stretch + 2 * pad;
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale * stretch, 0, pad * scale);
    ctx.textBaseline = 'alphabetic';
    for (const el of lines) {
      const lr = el.getBoundingClientRect();
      drawLine(ctx, el, pad + lr.left - r.left, lr.top - r.top);
    }
    tex.dispose(); // reallocate at the new size
    tex.needsUpdate = true;
    uniforms.uTexSize.value.set(canvas.width, canvas.height);
    uniforms.uTexPx.value = scale;
  }

  /** Per frame, before the composer renders. */
  function update() {
    pass.enabled = false;
    mesh.visible = false;
    if (!enabled) return;
    const depth = getDepthTarget();
    if (!h2El || !h2El.isConnected) {
      h2El = document.querySelector('.content-section[data-section="4"] .work-wrapper .heading-h2');
      lineEls = h2El ? [...h2El.querySelectorAll('.work-line')] : [];
    }
    const h2 = h2El, lines = lineEls;
    if (!depth || !h2 || !lines.length) return;
    if (!document.documentElement.classList.contains('craft-scene')) document.documentElement.classList.add('craft-scene');
    const W = window.innerWidth, vh = window.innerHeight;
    const r = h2.getBoundingClientRect();
    const behind = sideBySide.matches;
    const stretch = behind ? HEIGHT_STRETCH : 1;
    // The block as drawn: stretched about its centre.
    const midY = r.top + r.height / 2, hs = r.height * stretch;
    const top = midY - hs / 2, bottom = midY + hs / 2;
    const blurPx = reduceMotionMQ.matches ? 0 : BLUR_MAX_VH * vh;
    const pd = Math.ceil(blurPx * 1.25);
    const onScreen = !(bottom + pd < 0 || top - pd > vh);
    // Drawn and uploaded a couple of screens ahead, so arriving at the section doesn't also pay for drawing the
    // canvas and uploading it (that showed as a hitch on the way in).
    const near = bottom > -vh && top < 2.5 * vh;
    if (!onScreen && !near) return;

    const s = `${W}x${vh}|${Math.round(r.width)}x${Math.round(r.height)}|${stretch}|${document.fonts?.status}|${fontsIn}`;
    if (s !== sig) {
      sig = s;
      redraw(h2, lines, blurPx, stretch);
      if (!onScreen) renderer.initTexture(tex);
    }
    if (!onScreen) return;

    // Side by side, in the 3D scene (behind the head and the glass); in one column, in the pass after the glass.
    const home = behind && mainScene ? mainScene : scene;
    if (mesh.parent !== home) home.add(mesh);
    const inScene = home !== scene;
    mesh.material.depthTest = inScene;
    uniforms.uUseDepth.value = inScene ? 0 : 1;

    // The bands start just beyond where the words rest (the section centred), so they rest sharp.
    const section = h2.closest('.content-section');
    const rest = docTop(section) + section.offsetHeight / 2 - vh / 2;
    const shift = getScroll() - rest; // the words at rest sit this much lower than now
    const restTop = (top + shift) / vh, restBottom = (bottom + shift) / vh;
    uniforms.uTopFrom.value = Math.min(1 - BAND_MIN, Math.max(BAND_MIN, restTop - 0.03));
    uniforms.uBotFrom.value = Math.max(uniforms.uTopFrom.value + 0.05, Math.min(1 - BAND_MIN, restBottom + 0.03));
    uniforms.uBlurMaxPx.value = blurPx;

    uniforms.tDepth.value = depth.texture;
    uniforms.uDepthTexel.value.set(1 / Math.max(1, depth.width), 1 / Math.max(1, depth.height));
    uniforms.uNear.value = camera.near; uniforms.uFar.value = camera.far;
    const z = inScene ? TEXT_Z_BEHIND : TEXT_Z_OVER;
    uniforms.uTextDist.value = camera.position.z - z;

    // Mapped into the canvas's own box, not the window: on portrait phones the canvas is taller than the screen
    // (main.js handleResize) and keeps its size as the browser's toolbars come and go (the window's height doesn't).
    const box = renderer.domElement.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return;
    uniforms.uYToScreen.value.set(box.height / vh, box.top / vh);
    const w = r.width + 2 * pad, h = hs + 2 * pad;
    const worldW = (camera.right - camera.left) / camera.zoom, worldH = (camera.top - camera.bottom) / camera.zoom;
    const cx = (r.left + r.width / 2 - box.left) / box.width, cy = (midY - box.top) / box.height;
    v.set(cx * 2 - 1, 1 - cy * 2, 0).unproject(camera);
    mesh.position.set(v.x, v.y, z);
    mesh.scale.set((w / box.width) * worldW, (h / box.height) * worldH, 1);
    mesh.visible = true;
    pass.enabled = !inScene;
  }

  /** Compiles the words' shader in both places they can be drawn, under the loading screen (main.js): compiled on
   * first use, it held the scroll into the section for a moment. */
  function prewarm() {
    const wasVisible = mesh.visible, parent = mesh.parent;
    mesh.visible = true;
    try {
      for (const [target, depthTest] of [[mainScene, true], [scene, false]]) {
        if (!target) continue;
        target.add(mesh);
        mesh.material.depthTest = depthTest;
        renderer.compile(target, camera);
      }
    } catch {}
    (parent || scene).add(mesh);
    mesh.visible = wasVisible;
  }

  /** Around the scene's depth pre-pass (main.js): the words stay out of it. Returns the restore. */
  function hideForDepth() {
    const was = mesh.visible;
    mesh.visible = false;
    return () => { mesh.visible = was; };
  }

  /** Perf triage: off, the page shows its own copy and nothing is drawn here. */
  function setEnabled(on) {
    enabled = !!on;
    if (!enabled) { pass.enabled = false; mesh.visible = false; document.documentElement.classList.remove('craft-scene'); }
  }

  return { pass, update, setEnabled, hideForDepth, prewarm };
}
