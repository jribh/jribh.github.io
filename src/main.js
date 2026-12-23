import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

import { EffectComposer, RenderPass, EffectPass, SelectiveBloomEffect, SMAAEffect, SMAAPreset, HueSaturationEffect, BrightnessContrastEffect , Effect } from 'postprocessing';
import { reededParams, createReededPass, setReededResolution, tickReededTime, updateReeded as _updateReeded, createGrainPass, updateGrain, setReededDepth, setReededScrollProgress, setReededScrollRefractionMultiplier, setReededSplitScreenMode, setGlassFrost, createBlurPyramidPass, createBottomBlurPass, BottomBandPass, setSceneCalm, setPhoneLook, setGlassFluteScale, setGlassPaneBehind, setGlassZone } from './effects/OverlayEffects.js';
import { stepSceneCalm } from './sceneCalm.js';
import { createEyeLasers } from './eyeLasers.js';
import { createSceneText } from './sceneText.js';
import { createEmbers } from './embers.js';
import { gsap } from 'gsap';
import { logoAnimationComplete, logoProgress } from './logoTestAnim.js';
import { createLoadBar } from './loadProgress.js';
import { compileAhead } from './shaderWarmup.js';
import { needsWarmPaint, warmPaint } from './warmPaint.js';
import { createSceneTheme } from './sceneTheme.js';
import { DAWN, dawnFront, dawnCover } from './dawn.js';
import { iridUniforms, IRID_COVER_GLSL, IRID_LIGHT_GLSL, IRID_STUDIO_GLSL, IRID_ROOM_GLSL, IRID_EYE, IRID_EYE_VERTEX_PARS, IRID_EYE_VERTEX_MAIN, IRID_EYE_GLSL, iridBloom, iridSurfaceGLSL, iridBrushGLSL, IRID_LAG, IRID_VERTEX_PARS, IRID_VERTEX_MAIN, restUniforms, createIridMaterial, prepareHairGlass, setHairSorted } from './iridescence.js';
import { createHeadExpressions } from './headExpressions.js';
import { createHeadGroove } from './headGroove.js';
import { createEyeLook } from './eyeLook.js';
import { createScreenEdges } from './screenEdges.js';
import { COVER, WHOLE_GLASS, ONE_COLUMN } from './layout.js';

import hdriUrl from './assets/hdri_bg.hdr';
import modelUrl from './assets/head_packed.glb';
import shadowMaskUrl from './assets/Head_Shadowmask.png';
// Baked themes (light and iridescent modes, loaded on first use, sceneTheme.js): made in Blender by npm run
// head:build (tools/head/themes.py).
import headThemes from './assets/head-themes/index.js';
import bgAudioUrl from './assets/bg_audio.mp3';

let headContainer = document.querySelector("#head-container");
headContainer.style.overflow = "default";
let currentTime;

// Audio visualizer globals (declared early to avoid TDZ in animate)
let bgAudio = null;
let isAudioPlaying = false;
let audioContext = null;
let analyser = null;
let gainNode = null;
let dataArray = null;

// Startup sequence state
let startupActive = true;
let startupCameraZoomKilled = false; // Track if we've killed the startup camera zoom tween
// The face rig (faceRigEditor.js, temporary): a switch at the top left with handles on the face, to try out expressions.
// On a dev server, and on a built site only at an address with ?rig, so visitors never see or load it. While faceRig.on,
// the face and the head are the rig's: hold (0..1) quiets the breath, view (degrees) is the head's turn and tilt.
const FACE_RIG = process.env.NODE_ENV !== 'production' || new URLSearchParams(window.location.search).has('rig');
const faceRig = { on: false, hold: 0, view: { right: 0, up: 0, tilt: 0 }, update() {} };
// The iridescent light's eyes, rings or the whole eye alight (eyeSwitch.js, temporary): shown as the face rig's switch is, or with ?eyes.
const EYE_SWITCH = process.env.NODE_ENV !== 'production' || new URLSearchParams(window.location.search).has('eyes');
let allowHeadLook = false;
let allowBreathing = false; // both chin & shoulder breathing enabled together after startup
const eyeMeshes = [];
// The head's materials share these (patchHeadMaterial). uTheme: how far a baked theme (light mode) has replaced the dark, lit head:
// its maps, by material, are the head as Blender baked it in that theme's room, shown as they are. Once the change
// is complete the head draws with plain unlit materials of those maps instead (headThemeMeshes), which cost less
// than the lit ones. eyeTheme: the theme's eye colour (its Blender material's).
const headLook = {
  uBody: { value: 0.75 }, // the sweater's lit-face level (SWEATER_BODY_LEVEL, raised in section 2's wash)
  uTheme: { value: 0 },
  maps: { Face: { value: null }, Hair: { value: null }, Sweater: { value: null }, Eyes: { value: null } },
  eyeTheme: { value: new THREE.Color(0xF6F0E6) },
};
// The meshes a theme re-dresses: { mesh, key (Face, Hair, Sweater, or Eyes for the eyes' cups), lit (its own
// material), baked (light mode, unlit), irid (iridescent mode's) }.
const headThemeMeshes = [];
// The modes (applySceneTheme): _themeHead light mode's progress (0 dark .. 1 light, of what the iridescent light
// hasn't covered), _themeRoom how light the room is at the screen's two edges. _themeShares: each look's share of the whole, for what isn't
// decided per pixel (the grade, the grain, the eyes), by how much of the middle of the screen the iridescent light has.
let _themeRoom = { top: 0, bottom: 0 }, _themeHead = 0;
let _themeShares = { d: 1, l: 0, i: 0 };
const _themeMix = (d, l, i = d) => d * _themeShares.d + l * _themeShares.l + i * _themeShares.i;
const initialChinLiftRad = -0.25; // slight look up during startup
// The intro: the glass's pane (depth from the camera, as reededParams.depthD0/D1) starts further back than its place
// (198.5–201.5), so more of the head stands in front of it, and comes forward to its place as the head settles.
// The eyes 80% shut, and their glow a dim blue (a share of the full emissive colour) until they open.
const INTRO_PANE = { d0: 208, d1: 211 };
const INTRO_EYES_SHUT = 0.8;
// The intro's dark hold: the head looking down, eyes shut, the room's lights off, from when the picture comes up
// (DARK_AT, s) to when they come on. Its look, tuned here: the tone-mapping exposure, the grade's saturation (-1
// grey .. 0 as is), and how much of the environment's reflection the head's metal keeps (the lights are nearly
// off, but the metal also reflects the HDRI, which they don't dim: it kept the face bright), each eased back to
// its normal as the lights come on.
const INTRO_DARK = { at: 0.62, hold: 1.0, exposure: 0.28, saturation: -0.88, env: 0.50 };
const INTRO_EYE_GLOW = 0.45; // under the intro's exposure (0.3), about 14% of the open eyes' glow

// Touch-device detection (phones/tablets)
const IS_TOUCH_DEVICE = (function(){
  try {
    if (window.matchMedia && window.matchMedia('(pointer:coarse)').matches) return true;
    if ('ontouchstart' in window) return true;
    const ua = (navigator.userAgent || '').toLowerCase();
    return /mobi|iphone|ipad|android|tablet/.test(ua);
  } catch { return false; }
})();

const PREFERS_REDUCED_MOTION = (function(){
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch { return false; }
})();

// Width-based phone check using existing breakpoints (phones < 500px, tablets >= 500px)
function isPhoneWidth() {
  try {
    const vw = window.visualViewport ? Math.floor(window.visualViewport.width) : window.innerWidth;
    return vw < 500; // matches usage elsewhere (phone < 500, tablet 500-1100)
  } catch { return false; }
}

const inactivityThreshold = 5000; // time before head moves back to position

const WIND_BASE_TS = 1.0;

let scene = new THREE.Scene();
// Nudge entire scene slightly to the right to correct off-center model
const SCENE_BASE_X = 0.35; // centres the off-centre model (contact moves it right: updateSection6Effects)
scene.position.x = SCENE_BASE_X;
let w = window.innerWidth;
let h = window.innerHeight;
let aspectRatio = w/h,
    fieldOfView = 30,
    nearPlane = 1,
    farPlane = 400;

let frustumSize = 32; // reduce this to increase zoom
let frustumHeight = 1; // increase this to bring lower

let camera = new THREE.OrthographicCamera(
    frustumSize*aspectRatio/-2, frustumSize*aspectRatio/2, frustumSize+frustumHeight, frustumHeight, nearPlane, farPlane
)

camera.position.set( 0, 0, 200);
// Startup: begin slightly zoomed-in (orthographic zoom > 1 zooms in)
const STARTUP_CAM_ZOOM = 1.06; // subtle close look
camera.zoom = STARTUP_CAM_ZOOM;
camera.updateProjectionMatrix();

const theCanvas = document.querySelector("#artboard");
const g2xEl = document.getElementById('g2x'); // optional red radial gradient overlay
// Ensure initial blackout
if (theCanvas) theCanvas.style.opacity = '0';
// Create a fullscreen loading overlay that fades in on startup

// Loading overlay fade durations (in milliseconds)
const LOADING_FADE_IN_MS = 200;
const LOADING_FADE_OUT_MS = 250;
// Helper to convert ms -> seconds for GSAP
const ms = (v) => Math.max(0, Number(v) || 0) / 1000;
// index.htm has it in the page from the first paint (black, --boot); made here only if it's missing.
const bootOverlay = document.querySelector('.loading-overlay--boot');
let blackoutEl = bootOverlay || document.createElement('div');
blackoutEl.className = 'loading-overlay';
const loadingContent = document.createElement('div');
loadingContent.className = 'loading-overlay__content';

loadingContent.appendChild(document.createElement('div')); // Placeholder that will be replaced by animated logo
// The bar under the logo, filled as the scene loads (loadProgress.js).
const loadBar = createLoadBar(loadingContent, { reducedMotion: PREFERS_REDUCED_MOTION, gate: logoProgress });
blackoutEl.appendChild(loadingContent);
if (!bootOverlay) document.body.appendChild(blackoutEl);
// Already covering the page: stays black, and only the logo fades in.
gsap.set(blackoutEl, { opacity: bootOverlay ? 1 : 0 });
gsap.set(loadingContent, { opacity: 0, y: 16 });

// Helper: build a fullscreen "vertical blinds" overlay for curtain-style transitions
function createBlindsOverlay(stripeCount) {
  const vw = window.visualViewport ? Math.floor(window.visualViewport.width) : window.innerWidth;
  // Choose a sensible default by width bucket if not provided
  const count = Math.max(1, stripeCount || (vw >= 1440 ? 1 : vw >= 1024 ? 1 : vw >= 600 ? 1 : 1));
  const wrap = document.createElement('div');
  wrap.className = 'blinds-overlay';
  wrap.style.setProperty('--blinds-count', String(count));
  for (let i = 0; i < count; i++) {
    const s = document.createElement('div');
    s.className = 'blinds-overlay__stripe';
    wrap.appendChild(s);
  }
  document.body.appendChild(wrap);
  return wrap;
}

let overlayActivated = false;
let logoAnimReady = false;
let scrollBlocked = false;

// Handler to prevent scrolling during loading
const preventScroll = (e) => {
  if (scrollBlocked) {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }
};

// Handler to prevent keyboard scrolling
const preventKeyboardScroll = (e) => {
  if (scrollBlocked) {
    const keys = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '];
    if (keys.includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  }
};

// Wait for logo animation to complete
logoAnimationComplete.then(() => {
  logoAnimReady = true;
  tryStartStartupSequence();
});

const activateLoadingOverlay = () => {
  if (overlayActivated) return;
  overlayActivated = true;
  scrollBlocked = true;
  blackoutEl.style.pointerEvents = 'auto';
  
  // Block scrolling during loading
  document.body.style.overflow = 'hidden';
  document.body.style.position = 'fixed';
  document.body.style.width = '100%';
  document.body.style.top = '0';
  if (typeof window.visualViewport !== 'undefined') {
    document.documentElement.style.overflow = 'hidden';
  }
  
  // Prevent scroll events
  window.addEventListener('scroll', preventScroll, { passive: false, capture: true });
  window.addEventListener('wheel', preventScroll, { passive: false, capture: true });
  window.addEventListener('touchmove', preventScroll, { passive: false, capture: true });
  window.addEventListener('keydown', preventKeyboardScroll, { passive: false, capture: true });
  document.addEventListener('scroll', preventScroll, { passive: false, capture: true });
  
  if (PREFERS_REDUCED_MOTION) {
    gsap.set(blackoutEl, { opacity: 1 });
    gsap.set(loadingContent, { opacity: 1, y: 0 });
    return;
  }
  const fadeInTl = gsap.timeline();
  fadeInTl.to(blackoutEl, { opacity: 1, duration: ms(LOADING_FADE_IN_MS), ease: 'power2.out' }, 0);
  fadeInTl.to(loadingContent, { opacity: 1, duration: ms(LOADING_FADE_IN_MS), ease: 'power2.out' }, 0.1);
};

if (document.readyState === 'complete') {
  requestAnimationFrame(activateLoadingOverlay);
} else {
  window.addEventListener('load', () => requestAnimationFrame(activateLoadingOverlay), { once: true });
  requestAnimationFrame(activateLoadingOverlay);
}

const loadingManager = new THREE.LoadingManager();
let assetsReady = false;
let modelReady = false;
let startupTriggered = false;
let finishShaders = null; // the shaders asked for early (shaderWarmup.js), made ready before the first frame
let warmFirst = false;   // a first visit: the page's painting is warmed up before the bar's last stretch (warmPaint.js)
let warming = false;     // ...while it is

loadingManager.onProgress = (_url, itemsLoaded, itemsTotal) => {
  loadBar.set('files', itemsTotal ? itemsLoaded / itemsTotal : 0);
};

loadingManager.onLoad = () => {
  assetsReady = true;
  tryStartStartupSequence();
};

loadingManager.onError = (url) => {
  console.warn(`Asset failed to load: ${url}`);
  assetsReady = true;
  tryStartStartupSequence();
};

function tryStartStartupSequence() {
  if (startupTriggered) return;
  if (assetsReady && modelReady && !finishShaders) {
    finishShaders = compileShadersAhead();
    warmFirst = needsWarmPaint();
    if (!warmFirst) loadBar.set('ready', 1);
  }
  if (!assetsReady || !modelReady || !logoAnimReady) return;
  startupTriggered = true;
  finishShaders();
  // A first visit: the logo is drawn and resting, and the page's own painting is warmed up behind it (warmPaint.js),
  // after the scene's first frame. The bar runs its last stretch once only easy steps of it are left.
  const ready = () => loadBar.set('ready', 1);
  const warmed = warmFirst && new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
    warming = true;
    warmPaint(ready).catch(() => {}).then(() => { warming = false; ready(); done(); });
  })));
  // Once the bar is full: the scene starts rendering (see animate). Its first frame compiles the shaders, which
  // can hold a phone for a moment: let it happen while the logo and the full bar rest, then start the reveal two
  // frames later, so the reveal's first frames run smooth.
  // The in-scene words' shader too: compiled on its first use, it held the first scroll from screen 1 to 2.
  Promise.all([loadBar.whenFull, warmed]).then(() => {
    sceneText.prewarm();
    embers.prewarm();
    prewarmLooks();
    requestAnimationFrame(() => requestAnimationFrame(() => startStartupSequence()));
  });
}



theCanvas.style.overflow = "hidden";
theCanvas.style.left = '0';
theCanvas.style.position = 'fixed';
// Touch devices: the colours the scene fades into at the screen's top and bottom edges, which Safari carries on under
// its bars (screenEdges.js), read from the scene's edges after a frame (animate()).
const screenEdges = createScreenEdges(theCanvas, { enabled: IS_TOUCH_DEVICE });

// No multisampling on the canvas: everything reaches it through the post-processing chain, whose last pass is one
// full-screen quad, so a multisampled screen buffer only cost a resolve of every pixel, every frame (SMAA does the
// antialiasing, on the scene's own render).
let renderer = new THREE.WebGLRenderer({
    canvas : theCanvas,
    alpha : true,
    antialias : false
})

THREE.Cache.clear();

// One three.js "frame" per animation frame (animate() resets it), not one per render() call. The scene is
// rendered several times a frame (depth pass, the picture, the bloom's selection), and each new frame made
// every skinned mesh of the head upload its skeleton again: ~17 texture uploads a frame instead of ~6.
renderer.info.autoReset = false;
// The live site doesn't stop to check each shader for errors, so they are built side by side (shaderWarmup.js).
if (process.env.NODE_ENV === 'production') renderer.debug.checkShaderErrors = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setClearColor( 0x000000, 0 ); // the default
renderer.shadowMap.enabled = true;
renderer.physicallyCorrectLights = true;
renderer.toneMappingExposure = 0.0;
// Prefer maximum available anisotropy for crisper textures
const MAX_ANISOTROPY = (renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function')
  ? renderer.capabilities.getMaxAnisotropy()
  : 1;

const renderScene = new RenderPass(scene, camera)
const composer = new EffectComposer(renderer)

const BLOOM = 2.2;
const bloomEffect = new SelectiveBloomEffect( scene, camera, {
  intensity: BLOOM,
  radius: 0.8,                 // wider spread
  luminanceThreshold: 0.02,    // bloom earlier
  luminanceSmoothing: 0.03
});

// Reeded Glass (external module): create pass + expose a window updater for convenience
let _reedEffect = null;
let _reedPass = null;
window.reededParams = reededParams; // expose for quick console tweaks
window.updateReeded = (partial)=> _updateReeded(_reedEffect, _reedPass, partial);

// Fullscreen gradient background plane
let _bgGrad = null;
// Black bottom cover plane for portrait phones
let _bottomCover = null;
// Store default background glow intensities for startup animation
let _bgGlow1Default = 0.9;
let _bgGlow2Default = 0.55;

function ensureBottomCover(){
  if (_bottomCover) return _bottomCover;
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  // Shader with feathered top edge (fade alpha near top)
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor:    { value: new THREE.Color(0x000000) },
      uOpacity:  { value: 1.0 },
      uFeather:  { value: 0.5 } // fraction of height to feather at top (increased blur)
    },
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uFeather;
      void main(){
        // Fade out only near the top edge: fully opaque below, smooth to 0 at top
        float a = 1.0 - smoothstep(1.0 - uFeather, 1.0, vUv.y);
        gl_FragColor = vec4(uColor, a * uOpacity);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BottomCoverPlane';
  // Draw last and above everything to hide seam
  mesh.renderOrder = 999;
  mesh.position.z = 100; // well in front of scene content
  mesh.visible = false;  // enabled only when needed
  scene.add(mesh);
  _bottomCover = mesh;
  return mesh;
}

// Optional: allow runtime tuning of feather width (0..0.6 recommended)
window.setBottomCoverFeather = function(v){
  const m = ensureBottomCover();
  if (m && m.material && m.material.uniforms && m.material.uniforms.uFeather){
    m.material.uniforms.uFeather.value = Math.max(0.0, Math.min(0.6, Number(v) || 0));
  }
};

function updateBottomCoverPlane(coverHeight){
  const m = ensureBottomCover();
  if (!coverHeight || coverHeight <= 0){ m.visible = false; return; }
  // Fit to current camera frustum width and requested cover height, align to bottom
  const fw = (camera.right - camera.left);
  const fh = (camera.top - camera.bottom);
  m.visible = true;
  m.scale.set(fw, coverHeight, 1);
  m.position.x = (camera.left + camera.right) * 0.5;
  m.position.y = camera.bottom + coverHeight * 0.5;
}

// Phones get a darker background: a dimmer blue top, softer glows and a fade to the page colour at the
// top of the frame, so the CSS fade at the top edge (.screen-edge--top) isn't a sudden change.
// Same breakpoint as that CSS: touch devices up to 768px wide.
function useDarkPhoneBackground() {
  if (!IS_TOUCH_DEVICE) return false;
  const vw = window.visualViewport ? Math.floor(window.visualViewport.width) : window.innerWidth;
  return vw <= 768;
}
const BG_TOP_COLOR = { desktop: 0x131347, phone: 0x0F1129 };
// Iridescent light (iridescence.js), as the scene's passes and motion take it.
const IRID_SCENE = {
  glassDisp: 4.5,    // × the reeds' dispersion where the switch has it everywhere: rainbow fringes along them
  lightEase: 2.5,    // the moving light (uIridLight) follows the cursor at this rate (1/s)
  scrollFlow: 2,     // s of the lights' drift per screen scrolled
};
const BG_TOP_COLOR_SCROLLED = { desktop: 0x0C0F21, phone: 0x07081A };
function bgTopColors() {
  const k = useDarkPhoneBackground() ? 'phone' : 'desktop';
  return [BG_TOP_COLOR[k], BG_TOP_COLOR_SCROLLED[k]];
}

// A unit plane that reaches `k` of its width further out on each side, its UVs running on past 0..1 to match:
// everything a shader draws by UV stays where it was, and the extra covers what the scene's shift at contact
// uncovers (updateSection6Effects). Off screen it costs nothing: the rasteriser clips it.
function widePlane(k) {
  const geo = new THREE.PlaneGeometry(1 + 2 * k, 1, 1, 1);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (1 + 2 * k) - k);
  return geo;
}

function createGradientBackground() {
  if (_bgGrad) return;
  // The room moves with the scene, so at contact (shifted right) its left edge came into view where the screen is
  // narrow for its height (4:3 and portrait tablets): half a plane's width more on each side covers any shift.
  const geo = widePlane(0.5);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
  uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
  uTopColor: { value: new THREE.Color(bgTopColors()[0]) },
  uBottomColor: { value: new THREE.Color(0x0A0707) },
  // Radial red glow (#77211A), centered horizontally, 25% from bottom
  uGlowColor: { value: new THREE.Color(0x77211A) },
  uGlowCenter: { value: new THREE.Vector2(0.5, 0.25) },
  uGlowRadius: { value: 0.43 },
  uGlowIntensity: { value: 0.9 },
  // Additional large static glow on top-left (replacing removed blob)
  uGlow2Color: { value: new THREE.Color(0x810C01) },
  uGlow2Center: { value: new THREE.Vector2(0.04, 0.70) },
  uGlow2Radius: { value: 0.62 },
  uGlow2Intensity: { value: 0.55 },
  // Phone darkening (see useDarkPhoneBackground). Scales are separate from the intensities above,
  // which the intro and music reactivity animate.
  uGlowScale: { value: 1.0 },
  uGlow2Scale: { value: 1.0 },
  uTopFade: { value: 0.0 },                       // 0 = off, 1 = full fade to uFadeColor at the top
  uFadeColor: { value: new THREE.Color(0x060607) }, // --bg-canvas
  uBleed: { value: 1.4 },                         // plane size / frustum size, to find the screen top
  // Section 2's colour (updateSection2Wash): a deep rose-wine, lighter at the top of the screen
  uWashTop: { value: new THREE.Color(0xB33456) },  // the grade (hue, saturation, brightness) takes it to ~#6A2A39
  uWashBottom: { value: new THREE.Color(0x3A0F20) },
  uWashFrom: { value: 9.0 },  // screen y (0 top, 1 bottom) of section 2's top edge
  uWashTo: { value: 9.0 },    // ... and of section 3's
  uWashSoft: { value: 0.45 }, // half-width of the soft edges, in screen heights
  // The wash's warm heart: a soft amber light behind the head, which grows out of the red glow at the bottom
  // middle (uGlow) as the wash comes in and sinks back into it as it leaves (updateWashHalo).
  uHaloColor: { value: new THREE.Color(0xF4A64A) },
  uHalo: { value: 0.0 },
  uHaloCenter: { value: new THREE.Vector2(0.5, 0.25) },
  uHaloRadius: { value: 0.1 },
  // Light mode (sceneTheme.js): a pale, warm room, which the dark one above turns into by uLight. Its wash comes
  // and goes with the dark one, in a light tone: a faint blush for section 2.
  uStartDim: { value: 1.0 }, // the intro's dark room: 1 until the lights come on, then 0 (startStartupSequence)
  uLight: { value: 0.0 },
  uLightTo: { value: 1.0 }, // which side of the front is light: +1 inside it, -1 outside (sceneTheme.js, spread)
  uLightTop: { value: new THREE.Color(0xEEE7DE) },
  uLightBottom: { value: new THREE.Color(0xE7DED3) },
  uLightWashTop: { value: new THREE.Color(0xEFE2DD) },
  uLightWashBottom: { value: new THREE.Color(0xE2CFCB) },
  uLightGlow: { value: new THREE.Color(0xF3D2B8) },
  uWashOn: { value: 1.0 }, // section 2's wash and its heart: only where the iridescent light is held off (sceneTheme.js)
  // Iridescent light (iridescence.js): its room, where it has reached.
  ...iridUniforms,
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vScreenY;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vScreenY = 0.5 - 0.5 * gl_Position.y / gl_Position.w;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform vec3 uTopColor;
      uniform vec3 uBottomColor;
      uniform vec2 uResolution;
      uniform vec3 uGlowColor; 
      uniform vec2 uGlowCenter; 
      uniform float uGlowRadius; 
      uniform float uGlowIntensity;
  // Second static glow (top-left)
  uniform vec3 uGlow2Color; 
  uniform vec2 uGlow2Center; 
  uniform float uGlow2Radius; 
  uniform float uGlow2Intensity;
  uniform float uGlowScale;
  uniform float uGlow2Scale;
  uniform float uTopFade;
  uniform vec3 uFadeColor;
  uniform float uBleed;
  uniform vec3 uWashTop;
  uniform vec3 uWashBottom;
  uniform float uWashFrom;
  uniform float uWashTo;
  uniform float uWashSoft;
  uniform vec3 uHaloColor;
  uniform float uHalo;
  uniform vec2 uHaloCenter;
  uniform float uHaloRadius;
  uniform float uStartDim;
  uniform float uLight;
  uniform float uLightTo;
  uniform vec3 uLightTop;
  uniform vec3 uLightBottom;
  uniform vec3 uLightWashTop;
  uniform vec3 uLightWashBottom;
  uniform vec3 uLightGlow;
  uniform float uWashOn;
  varying float vScreenY;
  ${IRID_COVER_GLSL}
  ${IRID_LIGHT_GLSL}
  ${IRID_ROOM_GLSL}

      // Colour mixes in OKLab, so navy to wine passes through clean, even tones rather than a grey-purple dip.
      vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
      vec3 toSrgb(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
      vec3 toOklab(vec3 c) {
        c = toLin(c);
        float l = pow(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 1.0 / 3.0);
        float m = pow(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 1.0 / 3.0);
        float s = pow(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 1.0 / 3.0);
        return vec3(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
      }
      vec3 fromOklab(vec3 c) {
        float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
        float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
        float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
        l = l * l * l; m = m * m * m; s = s * s * s;
        return toSrgb(vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                          -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                          -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s));
      }

      // How much of a wash is at screen y ys (from, to: its edges, screen y, 0 top, 1 bottom).
      float washAt(float from, float to, float ys) {
        return smoothstep(from - uWashSoft, from + uWashSoft, ys) * (1.0 - smoothstep(to - uWashSoft, to + uWashSoft, ys));
      }
      // A wash of colour between two very soft edges.
      vec3 applyWash(vec3 col, vec3 top, vec3 bottom, float from, float to, float ys) {
        float inWash = washAt(from, to, ys) * uWashOn;
        if (inWash < 0.001) return col;
        vec3 wash = mix(top, bottom, smoothstep(-0.05, 1.05, ys));
        return fromOklab(mix(toOklab(col), toOklab(wash), inWash));
      }

      vec3 screenBlend(vec3 base, vec3 over){
        return 1.0 - (1.0 - base) * (1.0 - over);
      }
      void main() {
        // Where the iridescent light has reached, its room (all of it, or up to the light's edge).
        float iw = 0.0;
        vec3 ic = vec3(0.0), iEdge = vec3(0.0);
        if (uIridOn > 0.5) {
          iw = iridCover(gl_FragCoord.xy, 0.0, iEdge);
          if (iw > 0.0005) {
            vec2 s = gl_FragCoord.xy / uIridRes;
            ic = iridRoom(vec2((s.x - 0.5) * uIridRes.x / uIridRes.y, s.y), iEdge);
          }
          if (iw > 0.9985) { gl_FragColor = vec4(ic, 1.0); return; }
        }
        // vUv.y is 1.0 at top and 0.0 at bottom for PlaneGeometry
        float t = 1.0 - clamp(vUv.y, 0.0, 1.0);
        vec3 col = mix(uTopColor, uBottomColor, t);

        // Section 2's wash: it rises from the bottom of the screen with section 2's top edge, and gives way
        // again as section 3's top edge comes up after it. Both edges are very soft, so it reads as the colour
        // of the light changing, not as a band. Lighter at the top of the screen, deep at the bottom.
        float ys = vScreenY;
        col = applyWash(col, uWashTop, uWashBottom, uWashFrom, uWashTo, ys);
        float aspect = max(uResolution.x, 1.0) / max(uResolution.y, 1.0);

        // The wash's warm heart, a soft disc of amber behind the head.
        if (uHalo > 0.001) {
          vec2 ph = vUv - uHaloCenter;
          ph.x *= aspect;
          float mh = 1.0 - smoothstep(0.0, max(uHaloRadius, 1e-4), length(ph));
          mh = mh * mh * (3.0 - 2.0 * mh);
          col = fromOklab(mix(toOklab(col), toOklab(uHaloColor), mh * uHalo));
        }

        // Circular blur gradient (aspect-correct) as a red glow behind the head (center-bottom)
        vec2 p = vUv - uGlowCenter;
        p.x *= aspect;
        float d = length(p);
        float m = 1.0 - smoothstep(0.0, max(uGlowRadius, 1e-4), d); // 1 at center -> 0 at radius
        // Slight softening
        m = pow(m, 1.4);
        vec3 glow = uGlowColor * (uGlowIntensity * uGlowScale * m);
        col = screenBlend(col, glow);

        // Large warm glow from top-left
        vec2 p2 = vUv - uGlow2Center;
        p2.x *= aspect;
        float d2 = length(p2);
        float m2 = 1.0 - smoothstep(0.0, max(uGlow2Radius, 1e-4), d2);
        m2 = pow(m2, 1.6);
        vec3 glow2 = uGlow2Color * (uGlow2Intensity * uGlow2Scale * m2);
        col = screenBlend(col, glow2);

        // Light mode: the pale room, with the same wash in a light tone and a soft warm light low behind the
        // shoulders, where the bake's peach light comes from. The dark room turns into it through OKLab.
        // Contact's other mode (dawnAt) comes up over whichever of the two the page is in.
        float dD = dawnAt(gl_FragCoord.xy, 0.0), lm = 0.0;
        if (uLight > 0.001 || uDawn.w > 0.5) {
          vec3 lc = mix(uLightTop, uLightBottom, smoothstep(0.0, 1.0, ys));
          lc = applyWash(lc, uLightWashTop, uLightWashBottom, uWashFrom, uWashTo, ys);
          vec2 pl = vUv - vec2(0.56, 0.3);
          pl.x *= aspect;
          float ml = 1.0 - smoothstep(0.0, 0.6, length(pl));
          lc = mix(lc, uLightGlow, 0.45 * ml * ml);
          // The new colour (light or dark) spreads out from the bottom centre, radially, in a soft front, like
          // section 2's wash rising, rather than fading everywhere at once (scrolling back up from the footer, it
          // draws back in instead). dn: 0 at the bottom centre,
          // 1 at the farthest top corner (in screen heights, so the front is round).
          float fw = 0.22;
          vec2 pr = vec2((vUv.x - 0.5) * aspect, 1.0 - ys);
          float dn = length(pr) / length(vec2(0.5 * aspect, 1.0));
          float prog = uLightTo > 0.0 ? uLight : 1.0 - uLight; // the front's reach
          float fp = prog * (1.0 + 2.0 * fw) - fw;
          float inside = 1.0 - smoothstep(fp - fw, fp + fw, dn); // 1 where the new colour has reached
          lm = uLight > 0.001 ? (uLightTo > 0.0 ? inside : 1.0 - inside) : 0.0;
          lm = mix(lm, uDawn.z, dD);
          vec3 lab = mix(toOklab(col), toOklab(lc), lm);
          // a sunrise between the two: ember low in it, peach toward the light (OKLab: a red, b yellow)
          float dM = 4.0 * dD * (1.0 - dD);
          lab += dM * vec3(0.015, 0.115 - 0.085 * lm, 0.060 + 0.010 * lm);
          col = fromOklab(lab);
        }

        // Fade to the page colour towards the top of the screen (phones)
        float screenY = (vUv.y - 0.5) * uBleed + 0.5; // 0 bottom .. 1 top of the frustum
        float f = smoothstep(0.45, 1.0, screenY);
        col = mix(col, mix(uFadeColor, uLightTop, lm), uTopFade * f * f * (3.0 - 2.0 * f) * 0.92);
        col *= mix(1.0, 0.18, uStartDim);
        if (iw > 0.0005) col = fromOklab(mix(toOklab(col), toOklab(ic), iw));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthTest: true,
    depthWrite: true,
    toneMapped: false
  });
  _bgGrad = new THREE.Mesh(geo, mat);
  _bgGrad.name = 'BackgroundGradientPlane';
  _bgGrad.renderOrder = -1000; // draw first
  _bgGrad.position.z = -80;    // behind everything else
  scene.add(_bgGrad);
}

function positionGradientBackgroundFromFrustum() {
  if (!_bgGrad) return;
  const fw = (camera.right - camera.left);
  const fh = (camera.top - camera.bottom);
  // A margin round the frame (the plane also reaches half its width further out at the sides: widePlane).
  const bleed = 1.4;
  _bgGrad.scale.set(fw * bleed, fh * bleed, 1);
  // Counter the scene's position so the background stays centered on the camera
  const cx = (camera.left + camera.right) * 0.5;
  const cy = (camera.top + camera.bottom) * 0.5;
  _bgGrad.position.x = cx - (scene.position?.x || 0);
  _bgGrad.position.y = cy - (scene.position?.y || 0);

  // Keep shader aware of CSS pixel resolution for consistent look
  const vw = window.visualViewport ? Math.floor(window.visualViewport.width) : window.innerWidth;
  const vh = window.visualViewport ? Math.floor(window.visualViewport.height) : window.innerHeight;
  const uRes = _bgGrad.material.uniforms.uResolution;
  if (uRes && uRes.value) uRes.value.set(vw, vh);

  const u = _bgGrad.material.uniforms;
  const phone = useDarkPhoneBackground();
  u.uBleed.value = bleed;
  u.uTopFade.value = phone ? 1.0 : 0.0;
  u.uGlowScale.value = phone ? 0.75 : 1.0;  // red glow behind the head
  u.uGlow2Scale.value = phone ? 0.45 : 1.0; // warm glow from the top left
}

// Section 2's wash on the background (see the gradient shader). It comes in with section 2's top edge, rising
// from the bottom of the screen. It holds while section 2 rests, then leaves the same way — darkness rising from
// the bottom — slowly, over about a screen of scroll that runs on past the moment section 3's right column starts
// to appear (textAnimations.js reveals it when its top is 36% down the screen, 70% below 1024px wide), so the
// two overlap. Positions are fractions of the screen height from the top.
const WASH_SOFT = 0.45;          // half-width of the wash's soft edges (the shader's uWashSoft)
const WASH_EXIT_LEAD_VH = 0.55;  // the exit starts this far before the column's reveal...
const WASH_EXIT_TAIL_VH = 0.45;  // ...and ends this far after it
const _offsetTop = (node) => { let t = 0; for (let n = node; n; n = n.offsetParent) t += n.offsetTop || 0; return t; };
const _smooth = (e0, e1, x) => { const t = _clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// Where the sections are, for everything the scroll drives here. Read from layout at most every 500 ms, and at
// once on a resize: other scripts write styles every frame, and reading offsetTop after them made the browser lay
// the page out again in the middle of each frame. The page's height only changes as images and fonts arrive,
// which half a second covers.
const _layout = { at: -1e9, w: 0, h: 0, n: 0, top: [], height: [], pageTop: [], enterpriseRight: 0, catsBottom: NaN, talkTop: NaN, wordsFeet: 0, wordsHeight: 0 };
function pageLayout() {
  const now = performance.now();
  if (_layout.n && now - _layout.at < 500 && _layout.w === window.innerWidth && _layout.h === window.innerHeight) return _layout;
  _layout.at = now; _layout.w = window.innerWidth; _layout.h = window.innerHeight;
  const sections = document.querySelectorAll('.content-section');
  _layout.n = sections.length;
  _layout.top = []; _layout.height = []; _layout.pageTop = [];
  sections.forEach((el) => {
    _layout.top.push(el.offsetTop);
    _layout.height.push(el.offsetHeight);
    _layout.pageTop.push(_offsetTop(el));
  });
  const right = sections[2] && sections[2].querySelector('.enterprise-right');
  _layout.enterpriseRight = right ? _offsetTop(right) : NaN;
  const cats = document.querySelector('.big-cats-grid'); // the end of Work: afterWorkTimeline
  _layout.catsBottom = cats ? _offsetTop(cats) + cats.offsetHeight : NaN;
  const talk = document.querySelector('#contact .contact-heading-wrapper'); // LET'S TALK: updateSection6Effects
  _layout.talkTop = talk ? _offsetTop(talk) : NaN;
  const words = document.getElementById('beyond-pretty-container'); // BEYOND PRETTY: updateCover
  _layout.wordsHeight = words ? words.offsetHeight : 0;
  _layout.wordsFeet = words ? _offsetTop(words) - _layout.pageTop[1] + _layout.wordsHeight : 0; // (below section 2's top)
  return _layout;
}

function updateSection2Wash() {
  if (!_bgGrad || !_bgGrad.material || !_bgGrad.material.uniforms) return;
  const L = pageLayout();
  if (L.n < 3) return;
  const y = getCurrentScrollPosition(), vh = window.innerHeight || 1;
  const revealAt = Number.isFinite(L.enterpriseRight) ? L.enterpriseRight - (window.innerWidth < 1024 ? 0.7 : 0.36) * vh : L.top[2];
  const exitStart = Math.max(L.top[1] + 0.2 * vh, revealAt - WASH_EXIT_LEAD_VH * vh);
  const exitEnd = revealAt + WASH_EXIT_TAIL_VH * vh;
  const k = _smooth(exitStart, Math.max(exitStart + 1, exitEnd), y);
  const from = (L.top[1] - y) / vh;
  const to = (1 + WASH_SOFT) - k * (1 + 2 * WASH_SOFT);
  const U = _bgGrad.material.uniforms;
  U.uWashFrom.value = from;
  U.uWashTo.value = to;
  // Its warm heart comes up as screen 2 arrives and sinks back as the wash leaves.
  const halo = _smooth(L.top[1] - 0.85 * vh, L.top[1] - 0.05 * vh, y) * (1 - k);
  updateWashHalo(halo);
  updateWashLighting(washAmount(from, to));
}

// The wash's heart (see the gradient shader): it grows out of the red glow at the bottom middle, rising to sit
// behind the head and opening out, and on the way out shrinks back down into that glow, where the light was all
// along, rather than sweeping off with the wash. Amber rather than orange, so it reads as a warmer light in the
// wine rather than more of the red.
const HALO = { from: [0.5, 0.25], to: [0.5, 0.57], r0: 0.08, r1: 0.42, strength: 0.58 };
function updateWashHalo(e) {
  const U = _bgGrad.material.uniforms;
  U.uHalo.value = HALO.strength * e * U.uWashOn.value;
  U.uHaloCenter.value.set(HALO.from[0], HALO.from[1] + (HALO.to[1] - HALO.from[1]) * e);
  U.uHaloRadius.value = HALO.r0 + (HALO.r1 - HALO.r0) * e;
}

// How much of the screen the wash covers, weighted to its middle, where the head is: the lights follow it.
function washAmount(from, to) {
  let amount = 0;
  for (const ys of [0.3, 0.45, 0.6, 0.75]) {
    amount += _smooth(from - WASH_SOFT, from + WASH_SOFT, ys) * (1 - _smooth(to - WASH_SOFT, to + WASH_SOFT, ys));
  }
  return amount / 4;
}

// The light in the room follows the wash: as section 2's background turns rose-wine, the soft fills that stand for
// the room's light (the sky of the hemisphere light, the two neutral overhead spots) shift toward it and the
// hemisphere's ground picks up a little of its colour, so the face reflects the room it's in; the cool top spot and
// the red key lights stay as they are, so the face keeps its blue-against-red modelling.
const _washTints = [];
function updateWashLighting(a) {
  if (!_washTints.length) {
    if (typeof hemLight === 'undefined') return;
    const t = (c, tint, amt) => ({ c, base: c.clone(), tint: new THREE.Color(tint), amt });
    _washTints.push(
      t(hemLight.color, 0xf0a2b6, 0.75),
      t(hemLight.groundColor, 0x5a1428, 1.0),
      t(topGrayLeftSpot.color, 0xc27a8e, 0.85),
      t(overheadNeutralSpot.color, 0xb87487, 0.85),
    );
  }
  const w = _clamp01(a) * _bgGrad.material.uniforms.uWashOn.value;
  for (const t of _washTints) t.c.copy(t.base).lerp(t.tint, w * t.amt);
  // The room's light has come up with the red: the sweater's faces follow it, a little.
  headLook.uBody.value = SWEATER_BODY_LEVEL + (SWEATER_BODY_LEVEL_WASH - SWEATER_BODY_LEVEL) * w;
}

// Update gradient colors based on scroll progress
const _scrolledTop = new THREE.Color();
function updateGradientColorsForScroll(scrollProgress) {
  if (!_bgGrad || !_bgGrad.material || !_bgGrad.material.uniforms) return;
  
  // Original top color: #1C214B (dark blue)
  // Target top color when scrolled: #050505 (almost black)
  // Phones use darker values (bgTopColors)
  const [topHex, scrolledHex] = bgTopColors();
  
  // Interpolate between original and scrolled top color
  _bgGrad.material.uniforms.uTopColor.value.set(topHex).lerp(_scrolledTop.set(scrolledHex), scrollProgress);
}

const hemLight = new THREE.HemisphereLight( 0xabd5f7, 0x000000, 40 );
scene.add( hemLight );

// Strong warm red point light from below/front center (under-face glow)
const underfacePointLight = new THREE.PointLight(0xE60E00, 3000, 12); // color, intensity, range
underfacePointLight.position.set(0, 8, -4);
scene.add(underfacePointLight);

// Warm red spotlight from slightly below, angled up toward hairline
const redUnderHairSpot = new THREE.SpotLight(0xE60E00, 3500, 40, Math.PI / 3.6, 0.8, 1);
redUnderHairSpot.position.set(0, 5, 4.5); // below head, toward camera
redUnderHairSpot.target.position.set(0, 8, 2.5); // aim toward hairline
redUnderHairSpot.target.updateMatrixWorld();
redUnderHairSpot.castShadow = false; // no shadows for performance
scene.add(redUnderHairSpot);
scene.add(redUnderHairSpot.target);

// Warm red spotlight from front-right side
const redFrontRightSpot = new THREE.SpotLight(0xE60E00, 1000);
redFrontRightSpot.angle = Math.PI / 7; // narrow beam
redFrontRightSpot.penumbra = 1; // soft edge
redFrontRightSpot.decay = 0.8; // falloff
redFrontRightSpot.distance = 50;
redFrontRightSpot.position.set(8, 10, 7);
redFrontRightSpot.target.position.set(14, 25, -4);
redFrontRightSpot.target.updateMatrixWorld();
scene.add(redFrontRightSpot);
scene.add(redFrontRightSpot.target);

// Narrow warm red spotlight from far upper-right
const redUpperRightSpot = new THREE.SpotLight(0x880800, 1200);
redUpperRightSpot.angle = Math.PI / 28; // very narrow
redUpperRightSpot.penumbra = 1; // soft edge
redUpperRightSpot.decay = 1.1; // falloff
redUpperRightSpot.distance = 50;
redUpperRightSpot.position.set(8, 22, 32);
redUpperRightSpot.target.position.set(6, 28, 0);
redUpperRightSpot.target.updateMatrixWorld();
scene.add(redUpperRightSpot);
scene.add(redUpperRightSpot.target);

// Warm red spotlight from left side
const redLeftSpot = new THREE.SpotLight(0x880800, 100);
redLeftSpot.angle = Math.PI / 7;
redLeftSpot.penumbra = 0.3;
redLeftSpot.decay = 1.3;
redLeftSpot.distance = 12;
redLeftSpot.position.set(-7, 9, 3);
redLeftSpot.target.position.set(0, 17, 11);
redLeftSpot.target.updateMatrixWorld();
scene.add(redLeftSpot);
scene.add(redLeftSpot.target);

// Top-down cool bluish spotlight
const topCoolBlueSpot = new THREE.SpotLight(0x75B3CA, 150);
topCoolBlueSpot.angle = Math.PI / 5;
topCoolBlueSpot.penumbra = 0.1;
topCoolBlueSpot.decay = 1;
topCoolBlueSpot.distance = 8;
topCoolBlueSpot.position.set(0, 33, 12);
topCoolBlueSpot.target.position.set(0, 0, -5);
topCoolBlueSpot.target.updateMatrixWorld();
scene.add(topCoolBlueSpot);
scene.add(topCoolBlueSpot.target);

// Top-down neutral gray spotlight from upper-left
const topGrayLeftSpot = new THREE.SpotLight(0x8D8D8D, 300);
topGrayLeftSpot.angle = Math.PI / 7;
topGrayLeftSpot.penumbra = 0.5;
topGrayLeftSpot.decay = 1;
topGrayLeftSpot.distance = 28;
topGrayLeftSpot.position.set(-8, 34, -3);
topGrayLeftSpot.target.position.set(-13, 0, 4);
topGrayLeftSpot.target.updateMatrixWorld();
scene.add(topGrayLeftSpot);
scene.add(topGrayLeftSpot.target);

// Overhead neutral gray spotlight from slightly front-right
const overheadNeutralSpot = new THREE.SpotLight(0x8D8D8D, 100);
overheadNeutralSpot.angle = Math.PI / 10;
overheadNeutralSpot.penumbra = 1.6;
overheadNeutralSpot.decay = 1;
overheadNeutralSpot.distance = 16;
overheadNeutralSpot.position.set(0, 30, 14);  // above head, slightly forward
overheadNeutralSpot.target.position.set(2, 22, 11); // aiming toward upper face/hair
overheadNeutralSpot.target.updateMatrixWorld();
scene.add(overheadNeutralSpot);
scene.add(overheadNeutralSpot.target);

// Collect all lights, remember their final intensities, and start at 10%
const allLights = [
  hemLight,
  underfacePointLight,
  redUnderHairSpot,
  redFrontRightSpot,
  redUpperRightSpot,
  redLeftSpot,
  topCoolBlueSpot,
  topGrayLeftSpot,
  overheadNeutralSpot
];

const LIGHTS_OFF_LEVEL = 0.03; // the room's lights before the eyes open, as a share of their final intensity
const lightFinalIntensities = new Map();
allLights.forEach(l => {
  if (!l) return;
  lightFinalIntensities.set(l, l.intensity);
  l.intensity = l.intensity * LIGHTS_OFF_LEVEL; // nearly off before the eyes open
});

// Music-reactive lighting configuration — EXPOSED FOR EASY TUNING
// Tip: You can change any of these at runtime with window.updateMusicReactiveConfig({...})
const musicReactiveConfig = {
  // 1) Analysis resolution and band selection
  // Larger fftSize => more frequency resolution (must be a power of two: 32..32768)
  fftSize: 256,
  // Frequency “bins” to average for each band (indexes into analyser.getByteFrequencyData array)
  bassBins: [0, 12], // Use lower bins for kick/bass (inclusive start, exclusive end)
  midBins: [12, 32], // Use low-mid for synth body

  // 2) Beat detection (for bright flashes on the main beat)
  // Uses a simple z-score on the chosen band with a cooldown so not every beat triggers
  beat: {
    band: 'mid',       // Which band to listen to for beat flashes: 'bass' | 'mid'
    thresholdZ: 1.6,    // Higher => fewer flashes; lower => more
    minIntervalMs: 420, // Minimum time between flashes (ms). ~420ms ≈ 143 BPM
    holdMs: 120,         // Time to hold max brightness after a trigger (ms)
    decayMs: 800        // Time to fade from max back to 0 after hold (ms)
  },

  // 3) Continuous (non-beat) movement so lights breathe with music between flashes
  // This keeps the scene alive even without major beat triggers
  cont: {
    bassGain: 0.5,    // Multiplier for bass continuous movement (0 => off, increase for more movement)
    midGain: 0.3,     // Multiplier for mid continuous movement (increase to see synth leads)
    hemAdd: 5        // Additive intensity for hemisphere light (base + this * level; increase for more breathing)
  },

  // 4) Flash amounts applied on each detected beat
  flash: {
    redMult: 1.2, // Multiplier applied to red spotlights on a beat (1 => no flash)
    hemAdd: 12    // Additive intensity applied to hemisphere light on a beat (0 => no flash)
  },

  // 5) How quickly lights move toward their targets (0..1 where 1=instant, 0=never)
  // Higher = snappier response, lower = smoother/delayed response
  responsiveness: {
    bass: 0.65,       // Bass light responsiveness (increase for snappier bass pulses)
    mid: 0.6,         // Mid light responsiveness (increase for snappier synth reactions)
    hem: 0.65         // Hemisphere responsiveness (increase for quicker scene breathing)
  },

  // 6) Debug: Set to true to see beat detection in console
  debugBeats: false
};

// Music-reactive lighting setup
// Note: Exclude cool/neutral lights and redUpperRightSpot as requested.
const reactiveLights = {
  bass: [underfacePointLight, redUnderHairSpot], // Low frequencies - red/warm
  mid: [redFrontRightSpot, redLeftSpot, hemLight],         // Mid frequencies - side reds
  ambient: [hemLight, overheadNeutralSpot]                            // Hemisphere ambient
};

// --- Simple beat detector state ---
const _beatState = {
  ema: 0,      // exponential moving average of band level
  ema2: 0,     // exponential moving average of squared level (for variance)
  init: false,
  lastTrigger: 0,
  flashStart: 0
};

// --- Base gradient glow intensities (set at startup) ---
let _bgGlow1BaseIntensity = 0.9;  // uGlowIntensity base
let _bgGlow2BaseIntensity = 0.55; // uGlow2Intensity base

function _updateBeatDetector(level01, nowMs) {
  // level01 is 0..1 normalized band level
  const alpha = 0.08; // smoothing for EMA (lower = smoother)
  if (!_beatState.init) {
    _beatState.ema = level01;
    _beatState.ema2 = level01 * level01;
    _beatState.init = true;
  } else {
    _beatState.ema = (1 - alpha) * _beatState.ema + alpha * level01;
    _beatState.ema2 = (1 - alpha) * _beatState.ema2 + alpha * level01 * level01;
  }

  const variance = Math.max(0, _beatState.ema2 - _beatState.ema * _beatState.ema);
  const std = Math.sqrt(variance + 1e-6);
  const z = std > 1e-5 ? (level01 - _beatState.ema) / std : 0;

  const cfg = musicReactiveConfig.beat;
  const elapsed = nowMs - _beatState.lastTrigger;
  if (z >= cfg.thresholdZ && elapsed >= cfg.minIntervalMs) {
    _beatState.lastTrigger = nowMs;
    _beatState.flashStart = nowMs; // begin hold/decay window
  }
}

function _getFlashLevel(nowMs) {
  // Returns 0..1 where 1 is full flash during hold, then decays to 0
  if (_beatState.flashStart === 0) return 0;
  const cfg = musicReactiveConfig.beat;
  const t = nowMs - _beatState.flashStart;
  if (t <= cfg.holdMs) return 1;
  const decayT = t - cfg.holdMs;
  if (decayT >= cfg.decayMs) return 0;
  return Math.max(0, 1 - decayT / cfg.decayMs);
}

function updateReactiveLighting() {
  if (!isAudioPlaying || !analyser || !dataArray) return;

  analyser.getByteFrequencyData(dataArray);

  // --- Aggregate bands ---
  const [b0, b1] = musicReactiveConfig.bassBins;
  const [m0, m1] = musicReactiveConfig.midBins;
  const mean = (from, to) => { let sum = 0; for (let k = from; k < to; k++) sum += dataArray[k]; return sum / Math.max(1, to - from); };
  const bass = mean(b0, b1);
  const mid = mean(m0, m1);
  const bassNorm = Math.pow(bass / 255, 1.3); // slightly emphasize
  const midNorm = Math.pow(mid / 255, 1.15);

  // --- Beat detector (uses selected band) ---
  const nowMs = performance.now();
  const beatBandLevel = musicReactiveConfig.beat.band === 'mid' ? midNorm : bassNorm;
  _updateBeatDetector(beatBandLevel, nowMs);
  const flash = _getFlashLevel(nowMs); // 0..1

  // --- Apply continuous modulation always ---
  reactiveLights.bass.forEach(light => {
    const base = lightFinalIntensities.get(light) || light.intensity;
    // Continuous modulation based on bass level
    const contMultiplier = 1 + bassNorm * musicReactiveConfig.cont.bassGain;
    // Add flash on top when beat is detected
    const flashMultiplier = flash * musicReactiveConfig.flash.redMult;
    const target = base * (contMultiplier + flashMultiplier) * currentSpotlightIntensity;
    light.intensity += (target - light.intensity) * musicReactiveConfig.responsiveness.bass;
  });

  reactiveLights.mid.forEach(light => {
    const base = lightFinalIntensities.get(light) || light.intensity;
    // Continuous modulation based on mid level
    const contMultiplier = 1 + midNorm * musicReactiveConfig.cont.midGain;
    // Add flash on top when beat is detected
    const flashMultiplier = flash * musicReactiveConfig.flash.redMult;
    const target = base * (contMultiplier + flashMultiplier) * currentSpotlightIntensity;
    light.intensity += (target - light.intensity) * musicReactiveConfig.responsiveness.mid;
  });

  reactiveLights.ambient.forEach(light => {
    const base = lightFinalIntensities.get(light) || light.intensity;
    // Continuous modulation based on mid level (hemisphere follows mid)
    const contAdd = midNorm * musicReactiveConfig.cont.hemAdd;
    // Add flash on top when beat is detected
    const flashAdd = flash * musicReactiveConfig.flash.hemAdd;
    const target = base + contAdd + flashAdd;
    light.intensity += (target - light.intensity) * musicReactiveConfig.responsiveness.hem;
  });

  // --- Modulate gradient background glow (center red glow behind neck) ---
  if (_bgGrad && _bgGrad.material && _bgGrad.material.uniforms) {
    const u = _bgGrad.material.uniforms;
    // Primary glow (center red glow behind neck) follows mid level with continuous modulation at reduced intensity
    const glowContMultiplier = 1 + midNorm * musicReactiveConfig.cont.midGain * 0.04; // 20% of previous modulation
    const glowFlashAdd = flash * musicReactiveConfig.flash.hemAdd * 0.03; // 20% of previous flash
    const glowTarget = _bgGlow1BaseIntensity * glowContMultiplier + glowFlashAdd;
    if (u.uGlowIntensity) {
      u.uGlowIntensity.value += (glowTarget - u.uGlowIntensity.value) * musicReactiveConfig.responsiveness.hem;
    }
  }
}

// Expose config updater for console tweaks
window.updateMusicReactiveConfig = function(updates) {
  Object.assign(musicReactiveConfig, updates);
  console.log('Music reactive lighting config updated:', musicReactiveConfig);
};

// Call once before adding any RectAreaLight

const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

new RGBELoader(loadingManager)
  .load(hdriUrl, (texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;

        // Create a scene just for rotation
        const hdrScene = new THREE.Scene();
        const hdrSphere = new THREE.Mesh(
            new THREE.SphereGeometry(1, 60, 40),
            new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide })
        );

        hdrSphere.rotation.y = THREE.MathUtils.degToRad(-90); 
        hdrScene.add(hdrSphere);

        const envMap = pmremGenerator.fromScene(hdrScene).texture;

        scene.environment = envMap;
        scene.background = envMap;

        pmremGenerator.dispose();
}, loadBar.bytes('hdri', 80e3));

let blackMaterial = new THREE.MeshBasicMaterial({
  color: 0x000000,
  side: THREE.DoubleSide,
  toneMapped: false,
  fog: false
});

// loading external GLTF head
let mixer, GLTFHead;

function loadGLTFHead(GLTFName) {
  const loader = new GLTFLoader(loadingManager);

    // Meshopt for geometry compression
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader.load(GLTFName, function (gltf) {
        GLTFHead = gltf.scene;
        let GLTFAnimations = gltf.animations;

        currentTime = 0;

        manipulateModel(GLTFHead, GLTFAnimations);

        // Initialize scroll-based effects to match current page position before startup
        initializeScrollEffectsFromCurrentPosition();
        
    modelReady = true;
    tryStartStartupSequence();

    }, loadBar.bytes('model'), function (error) {
        console.error(error);
    modelReady = true;
    tryStartStartupSequence();
    });
}

loadGLTFHead(modelUrl);

let chin, neck, head, leftShoulder, rightShoulder;
let headExpressions = null;
let eyeLook = null; // the eyes' gaze (eyeLook.js)
let _faceRigHost = null; // what the face rig works on (faceRigEditor.js)

function manipulateModel(model, animations) {
    
    mixer = new THREE.AnimationMixer(model);
    const windClip = THREE.AnimationClip.findByName(animations, 'Wind');
    if (windClip) mixer.clipAction(windClip).play();

    const materialConfigs = {
        Face: {
            metallic: 0.99,
            roughness: 0.38
        },
        Sweater: {
            metallic: 0,
            roughness: 1
        },
        Hair: {
            metallic: 1,
            roughness: 0.7
        }
    };

  const shadowMaskTexture = new THREE.TextureLoader(loadingManager).load(shadowMaskUrl);
    shadowMaskTexture.flipY = false;
    if (shadowMaskTexture) shadowMaskTexture.anisotropy = MAX_ANISOTROPY;

    // Helper: set max anisotropy on all textures a material may use
    function setMaterialMaxAnisotropy(mat){
      if (!mat) return;
      const maybeSet = (tex)=>{ if (tex && tex.isTexture) tex.anisotropy = Math.max(tex.anisotropy || 1, MAX_ANISOTROPY); };
      maybeSet(mat.map);
      maybeSet(mat.normalMap);
      maybeSet(mat.roughnessMap);
      maybeSet(mat.metalnessMap);
      maybeSet(mat.aoMap);
      maybeSet(mat.emissiveMap);
      maybeSet(mat.specularMap);
      maybeSet(mat.clearcoatNormalMap);
      maybeSet(mat.displacementMap);
    }

    // Helper: collect candidate names from node and a couple of ancestors
    function collectAncestorNamesLower(object3d) {
        const names = [];
        let current = object3d;
        for (let i = 0; i < 3 && current; i++) {
            if (current.name && typeof current.name === 'string') {
                names.push(current.name.toLowerCase());
            }
            current = current.parent;
        }
        return names;
    }

    // Helper: does any node/ancestor name equal or include token (case-insensitive)
    function nameMatches(object3d, token) {
        const t = token.toLowerCase();
        const pool = collectAncestorNamesLower(object3d);
        return pool.some(n => n === t || n.includes(t));
    }

    // Helper: find the config key that matches this node by name (node or ancestors)
    function getConfigKeyFor(object3d) {
        const pool = collectAncestorNamesLower(object3d);
        for (const key of Object.keys(materialConfigs)) {
            const k = key.toLowerCase();
            if (pool.some(n => n === k || n.includes(k))) return key;
        }
        return null;
    }

    model.traverse((child) => {
        if (child.type === 'SkinnedMesh') {
            child.frustumCulled = false;
        }
    if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
      // Sharpen texture filtering
      if (Array.isArray(child.material)) child.material.forEach(setMaterialMaxAnisotropy);
      else setMaterialMaxAnisotropy(child.material);

            // Add bloom to eyes (match node or ancestor names)
            if (nameMatches(child, 'eye')) {
                child.material.emissive = new THREE.Color('#0053ED');
                child.material.color.set('#2C2C2C');
                child.material.emissiveIntensity = 3;
                child.material.emissiveMap = child.material.map;
                bloomEffect.selection.add(child);
                // Track eyes for startup sequence
                child.userData.eyeOriginalEmissiveIntensity = child.material.emissiveIntensity;
                child.userData.eyeOriginalColor = child.material.color; // Store original color
                // The eyes' cups (their socket lining) take a theme's bake like the head; the glow takes its colour.
                const cup = child.material.name === 'Eye outer';
                child.geometry.computeBoundingBox();
                const { min, max } = child.geometry.boundingBox;
                patchEyeMaterial(child.material, cup ? 'Eyes' : null, (min.x + max.x) / 2);
                child.onBeforeRender = aimEyes; // (bones are in place by then)
                if (cup) headThemeMeshes.push({ mesh: child, key: 'Eyes', lit: child.material, baked: null, irid: null }); // (irid stays null: the eyes work their iridescent look out themselves, patchEyeMaterial)
                eyeMeshes.push(child);
            }

            // Apply black material to sweater_black by node/ancestor names
            if (nameMatches(child, 'sweater_black')) {
                child.material = blackMaterial;
            }
        }

        // (Not the collar's black lining: "sweater_black" also matches Sweater, and the sweater's shader patch reads the
        // lit shader's normal, which the basic black material doesn't have. It failed to compile, the lining wasn't
        // drawn, and the inside of the sweater showed lit at the collar's corners.)
        const cfgKey = child.isMesh && child.material !== blackMaterial ? getConfigKeyFor(child) : null;
        if (child.isMesh && cfgKey) {
            const params = materialConfigs[cfgKey];
            const mat = child.material;

            mat.metalness = params.metallic;
            mat.roughness = params.roughness;

            mat.onBeforeCompile = (shader) => {
                for (let key in params) {
                    if (key !== "metallic" && key !== "roughness") {
                        shader.uniforms[key] = { value: params[key] };
                    }
                }

                if (cfgKey === 'Face') {
                    shader.uniforms.shadowMask = { value: shadowMaskTexture };
                    shader.fragmentShader = `
                        uniform sampler2D shadowMask;
                    ` + shader.fragmentShader;
                }

                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <normal_fragment_maps>',
                    (cfgKey === 'Face') ? `
                    #include <normal_fragment_maps>
                    {
                      roughnessFactor = ${params.roughness.toFixed(3)};
                      float maskVal = texture2D(shadowMask, vUv).r;
                      diffuseColor.rgb *= (1.0 - maskVal);
                      roughnessFactor = mix(roughnessFactor, 1.0, maskVal);
                      metalnessFactor = mix(metalnessFactor, 0.0, maskVal);
                    }` : `#include <normal_fragment_maps>`
                );
            };

            setMaterialMaxAnisotropy(mat);
            patchHeadMaterial(mat, cfgKey, child);
            mat.needsUpdate = true;
            headThemeMeshes.push({ mesh: child, key: cfgKey, lit: mat, baked: null, irid: null, shadow: cfgKey === 'Face' ? shadowMaskTexture : null });
        }
    });

    // === Bone references ===
    model.traverse(o => {
        if (o.isBone && o.name === 'Chin') {
            chin = o;
            // Gate head look until startup finishes
            if (allowHeadLook) startHeadLook(chin);
        }
        if (o.isBone && o.name === 'Neck') neck = o;
        if (o.isBone && o.name === 'Head') head = o;
        if (o.isBone && o.name === 'Right_shoulder') rightShoulder = o;
        if (o.isBone && o.name === 'Left_shoulder') leftShoulder = o;
    });

    scene.add(model);
    // The embers ride the same wind as the hair (embers.js reads the strand tips' sway).
    try { embers.setWindSource(model, windClip, head); } catch {}
    // model.rotation.y -= 0.2;
    // The eyes' gaze, read from the rest pose (before the intro lifts the chin); it starts after the intro.
    eyeLook = createEyeLook(model, { reducedMotion: PREFERS_REDUCED_MOTION });
    placeEyes(model);
    const eyeAims = ['L', 'R'].map((sd) => model.getObjectByName('eyeAim' + sd) || model.getObjectByName('eyeAim.' + sd));
    if (eyeAims[0] && eyeAims[1]) _expr.bones = eyeAims; // where the eyes are on screen (driveExpressions)
    // Chin pose: slight up during startup, default otherwise
    chin.rotation.x = startupActive ? (Math.PI / 2 - initialChinLiftRad) : Math.PI / 2;

    // Smiles, raised brows and blinks (the model's Expr_* clips); they begin when the intro ends.
    headExpressions = createHeadExpressions(model, animations, { reducedMotion: PREFERS_REDUCED_MOTION });
    // Eyes nearly shut while the lights are off; they open as the lights come on (startStartupSequence, 'eyesOn').
    if (startupActive) headExpressions.closeEyes(INTRO_EYES_SHUT);
    _faceRigHost = { model, clips: animations, camera, scene, takeFace() { headExpressions.rest(); eyeLook.rest(); } };

  // Glow blobs removed
}

// The head's look, shared by its materials (headLook). uTheme blends to a baked theme's texel (see headLook), after tone
// mapping, so the bake shows as it was baked. Where the iridescent light has reached (iridCover, iridescence.js), its
// look replaces both: worked out first, so past the light's edge the shader stops there and never pays for the
// scene's lights (the hair turns to glass: premultiplied, see applySceneTheme). Added on top of the material's own
// onBeforeCompile; each kind of material gets its own program cache key, as the wrapped functions read the same.
function patchHeadMaterial(mat, key, mesh) {
  const prev = mat.onBeforeCompile;
  const brush = BRUSH[key] && !IS_TOUCH_DEVICE ? BRUSH[key] : null;
  const glass = key === 'Hair';
  const rest = restUniforms(mesh);
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev.call(mat, shader, r);
    shader.uniforms.uBody = headLook.uBody;
    shader.uniforms.uTheme = headLook.uTheme;
    shader.uniforms.mapTheme = headLook.maps[key] || headLook.maps.Face;
    Object.assign(shader.uniforms, iridUniforms, rest);
    shader.vertexShader = (glass ? '#define IRID_TIP\n' : '') + IRID_VERTEX_PARS +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + IRID_VERTEX_MAIN);
    let frag = shader.fragmentShader;
    const streaks = !!(brush && mat.map);
    if (streaks) {
      // Brushed metal: fine streaks along U of the brush UVs (TEXCOORD_1, 'uv2', tools/head/brush.py: each surface
      // of the face and each hair strip laid out along its length, in model units). gltfpack quantized them with the
      // material's own transform, its texture's (map.matrix). The streaks are grooves: they tilt the normal across
      // themselves (the texture's G, the level's slope), so the scene's lights pick them out; and they move the
      // metal's colour and roughness a little. One mipmapped texture read.
      const rows = brush.rows / 256 * BRUSH_UV_UNITS;
      shader.uniforms.brushMap = { value: brushTexture() };
      shader.uniforms.uBrushScale = { value: new THREE.Vector2(rows / brush.stretch, rows) };
      mat.map.updateMatrix();
      shader.uniforms.uBrushUvTransform = { value: mat.map.matrix.clone() };
      shader.vertexShader = 'uniform vec2 uBrushScale;\nuniform mat3 uBrushUvTransform;\nvarying vec2 vBrush;\n' +
        '#if !defined( USE_LIGHTMAP ) && !defined( USE_AOMAP )\nattribute vec2 uv2;\n#endif\n' +
        shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vBrush = (uBrushUvTransform * vec3(uv2, 1.0)).xy * uBrushScale;`);
      frag = 'uniform sampler2D brushMap;\nvarying vec2 vBrush;\n' + iridBrushGLSL(brush.depth) + frag.replace('#include <lights_physical_fragment>', `
      {
        vec2 bt = texture2D(brushMap, vBrush).rg - 0.5;
        diffuseColor.rgb *= 1.0 + ${brush.colour.toFixed(3)} * bt.x;
        roughnessFactor = clamp(roughnessFactor * (1.0 + ${brush.roughness.toFixed(3)} * bt.x), 0.04, 1.0);
        // the groove's height change per screen pixel: depth x slope per row (2 bt.y) x rows per pixel (256 per
        // unit of vBrush); then tilted as three's bump map does (perturbNormalArb)
        vec2 dHdxy = ${(brush.depth * 512).toFixed(5)} * bt.y * vec2(dFdx(vBrush.y), dFdy(vBrush.y));
        // (names prefixed: three's envmap chunk #defines r1 and others)
        vec3 brSx = dFdx(-vViewPosition), brSy = dFdy(-vViewPosition);
        vec3 brR1 = cross(brSy, normal), brR2 = cross(normal, brSx);
        float brDet = dot(brSx, brR1) * faceDirection;
        normal = normalize(abs(brDet) * normal - sign(brDet) * (dHdxy.x * brR1 + dHdxy.y * brR2));
      }
      #include <lights_physical_fragment>`);
    }
    shader.fragmentShader = 'uniform float uBody;\nuniform float uTheme;\nuniform sampler2D mapTheme;\n' +
      IRID_COVER_GLSL + IRID_LIGHT_GLSL + IRID_STUDIO_GLSL + iridSurfaceGLSL(key) +
      frag.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      // The iridescent light (iridescence.js): what it makes of this point, where it has reached. The textures are
      // read first, outside the branches that differ from pixel to pixel (their mip levels need the neighbours').
      float iW = 0.0;
      vec3 iEdge = vec3(0.0);
      vec4 iC = vec4(0.0);
      #ifdef USE_UV
      if (uIridOn > 0.5) {
        vec3 iN = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 iPaint = texture2D(map, vUv).rgb;
        float iShadow = ${key === 'Face' ? 'texture2D(shadowMask, vUv).r' : '0.0'};
        iW = iridCover(gl_FragCoord.xy, ${IRID_LAG}, iEdge);
        ${streaks ? `{
          vec2 iBt = texture2D(brushMap, vBrush).rg - 0.5;
          iN = iridBrush(iN, iBt, vViewPosition);
          iridStreak = iBt.x;
          iPaint *= 1.0 + ${brush.colour.toFixed(3)} * iBt.x;
        }` : ''}
        if (iW > 0.0005) {
          iC = iridSurface(iPaint, iShadow, iN, vTip);
          ${glass ? 'iC = iridThroughGlass(iC, iN, vTip);' : ''}
        }
        if (iW > 0.9985) { gl_FragColor = iC + vec4(iridEdgeLight(iN, iEdge) * iC.a, 0.0); return; }
      }
      #endif`).replace('#include <tonemapping_fragment>', `
      ${key === 'Sweater' ? `
      {
        // Red rim on the sweater's edges: where the surface turns away from the (orthographic) camera. It depends only
        // on the normal, so left and right match whatever the lights and the painted texture do.
        float swRim = 1.0 - clamp(abs(normal.z), 0.0, 1.0);
        gl_FragColor.rgb *= uBody;
        gl_FragColor.rgb += ${SWEATER_RIM_COLOUR} * ${SWEATER_RIM_STRENGTH.toFixed(3)} * pow(swRim, ${SWEATER_RIM_POWER.toFixed(2)});
      }` : ''}
      #include <tonemapping_fragment>
      #ifdef USE_UV
      if (uTheme > 0.0005 || uDawn.w > 0.5) {
        vec3 tC = texture2D(mapTheme, vUv).rgb;
        float tD = dawnAt(gl_FragCoord.xy, ${DAWN_LAG});
        gl_FragColor.rgb = mix(gl_FragColor.rgb, tC, mix(uTheme, uDawn.z, tD));
        // Contact's light on its way up: warm, from below, on what faces down and along the edges
        gl_FragColor.rgb += 4.0 * tD * (1.0 - tD) * vec3(0.60, 0.21, 0.08) * (0.10 + 0.55 * max(-normal.y, 0.0) + 0.55 * pow(1.0 - clamp(abs(normal.z), 0.0, 1.0), 2.0));
      }
      if (iW > 0.0005) gl_FragColor = mix(vec4(gl_FragColor.rgb, 1.0), iC, iW);
      if (iW > 0.0005) gl_FragColor.rgb += iridEdgeLight(normal, iEdge) * gl_FragColor.a;
      #endif`);
  };
  mat.customProgramCacheKey = () => 'head-' + key + (brush ? '-brush' : '');
}

const DAWN_LAG = '0.10'; // Contact's light reaches the head this much after the room behind it (screen heights)
const SWEATER_RIM_COLOUR = 'vec3(0.9, 0.07, 0.04)'; // the red key lights' colour
const SWEATER_RIM_STRENGTH = 0.5; // raise for a brighter rim
const SWEATER_RIM_POWER = 3.0; // higher: thinner, only at the very edge
const SWEATER_BODY_LEVEL = 0.75; // the lit faces' brightness (1 = as the lights leave them); low keeps mostly the silhouette
const SWEATER_BODY_LEVEL_WASH = SWEATER_BODY_LEVEL * 1.3; // the same while section 2's red wash covers the scene (the room's light is up)
// Brushed metal (patchHeadMaterial), desktop only, in dark mode (phones and light mode never draw it: judge changes
// on desktop, dark). Tune each material on its own line of BRUSH; save and reload, no model rebuild needed. A material
// left out gets no streaks at all.
//   rows       how dense the streaks are (rows of the streak texture per model unit). Higher: finer, tighter
//              streaks; too high and they blur into a flat sheen, too low and they turn into broad bands.
//   stretch    how much longer than wide the pattern is. Higher: longer, smoother streaks, less change along each.
//   depth      how deep the grooves are (model units; the head is about 20 tall). They tilt the normal, so the
//              lights pick them out. Higher: more relief, more highlight on the streaks, the rim light broken up more.
//   colour     how much the streaks darken and lighten the surface's colour. Higher: visible stripes even where no
//              light catches them.
//   roughness  how much the streaks change the sheen. Higher: a stronger difference in shine between streaks (0: none).
// Overall strength: the face and hair are shiny metal, so depth and roughness do most of the work (raise them for
// stronger streaks, lower them for subtler ones). The sweater is matte and dark, so it relies on colour (hence 1.6);
// raise its depth to break up its red rim more.
// The streaks' direction is not set here: it is baked into the model's brush UVs by tools/head/brush.py (the
// sweater: each flat panel straight along its edge that runs most nearly down, down the collar and out over the
// shoulders) and needs `npm run head:build` after a change. BRUSH_UV_UNITS is the model units across those UVs' 0-1
// and must match brush.py's UNITS: leave it alone.
const BRUSH_UV_UNITS = 80;
const BRUSH = {
  // rows, stretch, depth, colour, roughness: see above
  Face: { rows: 40, stretch: 4, depth: 0.0064, colour: 0.24, roughness: 0.2 },
  Hair: { rows: 50, stretch: 4, depth: 0.006, colour: 0.7, roughness: 0.2 },
  Sweater: { rows: 24, stretch: 4, depth: 0.008, colour: 1.6, roughness: 0.2 },
};
let _brushTexture = null;
// The streaks: 256 rows, each a random level, high-passed (below) and spread to a fixed contrast; along a row the
// level wavers a little (so a streak isn't one even line). R is the level, G its slope across the rows (for the
// normal). Tiles both ways. Made once, here, not downloaded.
function brushTexture() {
  if (_brushTexture) return _brushTexture;
  const N = 256;
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = new Float32Array(N), A = new Float32Array(N);
  for (let i = 0; i < N; i++) a[i] = (rand() + rand() + rand()) / 1.5 - 1;
  // High-passed: each row less the mean of the seven around it, so neighbouring rows differ and the streaks stay
  // one or two rows wide (plain random rows ran together into broad, soft strokes).
  for (let i = 0; i < N; i++) {
    let s7 = 0;
    for (let k = -3; k <= 3; k++) s7 += a[(i + k + N) % N];
    A[i] = a[i] - s7 / 7;
  }
  let m = 0, sd = 0;
  for (let i = 0; i < N; i++) m += A[i] / N;
  for (let i = 0; i < N; i++) sd += (A[i] - m) * (A[i] - m) / N;
  for (let i = 0; i < N; i++) A[i] = Math.max(-1, Math.min(1, 0.45 * (A[i] - m) / Math.sqrt(sd)));
  const data = new Uint8Array(N * N * 4);
  const byte = (x) => Math.max(0, Math.min(255, Math.round(127.5 + 127 * x)));
  for (let v = 0; v < N; v++) {
    const k = 1 + (v % 3), ph = rand() * Math.PI * 2;
    const slope = (A[(v + 1) % N] - A[(v + N - 1) % N]) / 2;
    for (let u = 0; u < N; u++) {
      const w = 0.85 + 0.15 * Math.sin((u / N) * Math.PI * 2 * k + ph);
      const o = (v * N + u) * 4;
      data[o] = byte(A[v] * w); data[o + 1] = byte(slope * w); data[o + 2] = 128; data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = MAX_ANISOTROPY;
  t.needsUpdate = true;
  _brushTexture = t;
  return t;
}

// A baked theme's eyes: its eye colour, flat (headLook.eyeTheme).
// The cups (mapKey 'Eyes', the eyes' socket lining) take the theme's bake instead, like the head. The iridescent light
// has eyes of its own: rings of light on balls of black glass (iridEye in iridescence.js), which the eyes' surfaces
// show wherever the light has reached them.
const _eyeGlow = { value: 1 };
const _eyeRig = {
  eyes: null, // each { bone (eyeAim), at: the ball's middle, in the bone's parent }, the one on the left of the screen first
  h: 1, ball: { value: [new THREE.Vector4(), new THREE.Vector4()] }, ring: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  dir: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] },
};
/** Where the balls are, from the gaze's bones at rest (tools/head/migrations/21: each 0.8 behind its disc, 4.898 apart). */
function placeEyes(model) {
  const bones = ['R', 'L'].map((s) => model.getObjectByName('eyeAim' + s) || model.getObjectByName('eyeAim.' + s));
  if (bones.some((b) => !b)) return;
  model.updateMatrixWorld(true);
  const at = bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
  const unit = at[0].distanceTo(at[1]) / 4.898;
  const eyes = bones.map((bone, i) => {
    const forward = new THREE.Vector3(0, 1, 0).transformDirection(bone.matrixWorld);
    return { bone, x: at[i].x, at: bone.parent.worldToLocal(at[i].clone().addScaledVector(forward, -0.415 * unit)) };
  }).sort((a, b) => a.x - b.x);
  const { ball, ring, lift } = IRID_EYE;
  _eyeRig.h = (Math.sqrt(ball * ball - ring * ring) + lift) * unit;
  for (let i = 0; i < 2; i++) { _eyeRig.ball.value[i].w = ball * unit; _eyeRig.ring.value[i].w = ring * unit; }
  _eyeRig.eyes = eyes;
}
const _eyeV = new THREE.Vector3(), _eyeD = new THREE.Vector3();
function aimEyes(_renderer, _scene, cam) {
  if (!_eyeRig.eyes || iridUniforms.uIridOn.value === 0) return;
  for (let i = 0; i < 2; i++) {
    const { bone, at } = _eyeRig.eyes[i], B = _eyeRig.ball.value[i], R = _eyeRig.ring.value[i];
    _eyeV.copy(at).applyMatrix4(bone.parent.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
    _eyeD.set(0, 1, 0).transformDirection(bone.matrixWorld).transformDirection(cam.matrixWorldInverse);
    B.x = _eyeV.x; B.y = _eyeV.y; B.z = _eyeV.z;
    _eyeV.addScaledVector(_eyeD, _eyeRig.h);
    R.x = _eyeV.x; R.y = _eyeV.y; R.z = _eyeV.z;
    _eyeRig.dir.value[i].copy(_eyeD);
  }
}
function patchEyeMaterial(mat, mapKey, eyeMid) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev.call(mat, shader, r);
    shader.uniforms.uTheme = headLook.uTheme;
    shader.uniforms.uEyeTheme = headLook.eyeTheme;
    if (mapKey) shader.uniforms.mapTheme = headLook.maps[mapKey];
    Object.assign(shader.uniforms, iridUniforms, { uEyeGlow: _eyeGlow, uEyeBall: _eyeRig.ball, uEyeRing: _eyeRig.ring, uEyeDir: _eyeRig.dir, uEyeMid: { value: eyeMid } });
    const target = mapKey ? 'texture2D(mapTheme, vUv).rgb' : 'uEyeTheme';
    shader.vertexShader = IRID_EYE_VERTEX_PARS + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + IRID_EYE_VERTEX_MAIN);
    shader.fragmentShader = 'uniform float uTheme;\nuniform vec3 uEyeTheme;\n' +
      (mapKey ? 'uniform sampler2D mapTheme;\n' : '') + IRID_COVER_GLSL + IRID_LIGHT_GLSL + IRID_STUDIO_GLSL + IRID_EYE_GLSL +
      shader.fragmentShader.replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
      if (uTheme > 0.0005 || uDawn.w > 0.5) {
        vec3 tC = ${target};
        gl_FragColor.rgb = mix(gl_FragColor.rgb, tC, mix(uTheme, uDawn.z, dawnAt(gl_FragCoord.xy, ${DAWN_LAG})));
      }
      if (uIridOn > 0.5) {
        vec3 iEdge;
        float iW = iridCover(gl_FragCoord.xy, 0.07, iEdge);
        if (iW > 0.0005) gl_FragColor.rgb = mix(gl_FragColor.rgb, iridEye(), iW);
      }`);
  };
  mat.customProgramCacheKey = () => 'head-eye' + (mapKey ? '-cup' : '');
}

// --- Tunables ---
const DEGREE_LIMIT = 25;
// The head's turn (the cursor's part, the scroll's and the restriction's change, together) follows its target on one
// critically damped spring (1/s): it gathers speed and slows down smoothly whatever the target does, never
// overshoots a target that holds still, and the parts can't lag each other and pull different ways. 18: 63% of a
// turn in 0.12 s and 95% in 0.26 s, as quick as the old follow of the cursor (a lag of 0.1 s); 12 felt heavy.
const LOOK_SPRING  = 18;
// How much the head attends to the cursor (0..1), a spring of its own: it lets go of a resting cursor slowly
// (inactivityThreshold) and picks it up again a little faster when it moves, without a jolt either way.
const ATTEND_SPRING  = 8;    // 1/s: picking the cursor up again (about 0.6 s)
const RELEASE_SPRING = 1.5;  // 1/s: letting go of a resting cursor (about 3 s)
const WAKE_PX        = 6;    // a resting cursor must move this far to count: a hand on the mouse wheel nudges it

// Breathing
const BREATH_SPEED_MS         = 0.0013;
const CHIN_BREATH_AMPL_RAD    = THREE.MathUtils.degToRad(1.1);
const SHOULDER_BREATH_AMPL    = 0.23;
const SHOULDER_PHASE          = Math.PI;
const BREATH_EASE_IN_MS       = 2000;
// The whole model follows the head's look a little (cursor, scroll and idle drift together), as a body does when we
// look somewhere: it turns toward it and drifts the same way, trailing the head. Subtle; reduced motion turns it off.
const BODY_TURN_DEG   = 2.3;    // yaw at a full 25° look
const BODY_SHIFT      = 0.2;   // sideways drift (scene units) at a full 25° look
const BODY_LOOK_TAU   = 0.3;    // s: how far the body trails the head

// After every resize event the cursor's position is unreliable for a moment (the eyes look about meanwhile)
const RESIZE_SETTLE_MS = 250;      // grace period after every resize event

// --- State ---
let mousecoords = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
let lastMouseMoveTime = Date.now();
let _headLookClock = new THREE.Clock();

// Breathing state
let _breathClockMs = Date.now();
let _breathPhase   = 0;
let _chinBreathOffset = 0;
let _shoulderGain = 0;
let _shoulderStartMs = Date.now();
let _baseLeftShoulderY = null;
let _baseRightShoulderY = null;
// The body's answer to the head's look (smoothed, so it trails the head): turn to screen right in -1..1, and the
// yaw (rad) and sideways shift (units) it puts on the whole model. Yaw is applied with section 6's in updateSection6Effects.
let _bodyLook = 0;
let _bodyYaw = 0;
let _chinGain = 0;
let _chinBreathActive = false;
let _chinStartMs = null;
let _lastResizeMs = 0;             // timestamp of last resize event
let _cursorAway = false;           // the cursor has left the window
let _cursorRestAt = null;          // where the cursor last moved for real (a resting cursor wakes WAKE_PX from it)

function _clamp01(v){ return Math.max(0, Math.min(1, v)); }

if (!IS_TOUCH_DEVICE) {
  document.addEventListener('mousemove', (e) => {
    const x = e.clientX, y = e.clientY;
    // A move to where the cursor already is (a browser's synthetic one, as the page moves under it) is no move.
    if (!_cursorAway && x === mousecoords.x && y === mousecoords.y) return;
    mousecoords = { x, y };
    _cursorAway = false;
    // A resting cursor only wakes the head once it has really moved: a nudge of a pixel or two (a hand on the
    // wheel while scrolling) used to turn the head back to it at full speed in the middle of the scroll.
    const now = Date.now();
    if (now - lastMouseMoveTime > inactivityThreshold && _cursorRestAt
      && Math.hypot(x - _cursorRestAt.x, y - _cursorRestAt.y) < WAKE_PX) return;
    lastMouseMoveTime = now;
    _cursorRestAt = { x, y };
  }, { passive: true });
  // Leaving the window: the head lets go of the cursor, as when it rests (window gets no mouseleave).
  document.documentElement.addEventListener('mouseleave', () => { _cursorAway = true; });
}

function _markResize() {
  _lastResizeMs = Date.now();
  // While layout is fluid, steer target to center briefly to avoid random jumps
  mousecoords = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}
window.addEventListener('resize', _markResize, { passive: true });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', _markResize, { passive: true });
}

let _headLookRunning = false;

// --- The head's look ---
// The head takes a pose of its own on every screen and turns from one to the next as the page scrolls between
// them, on every device (the scroll look). On desktop the cursor's direction is added to it, scaled by how much
// the head attends to the cursor (_attend) and by how far it may turn there (the restriction, moveJoint). Their sum
// is the target (_lookTarget, offsets from the bone's rest) and one spring (_look, LOOK_SPRING) takes the head
// there: the cursor and the scroll never pull against each other, and no change in either starts or stops with a
// jolt. The idle drift, the breath and the music are smooth already and are added after it.
const _reduceMotionMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const _scrollLook = { x: 0, y: 0, z: 0 };    // the scroll's pose this frame (unsmoothed: the spring does that)
const _lookTarget = { x: 0, y: 0, z: 0 };    // cursor + scroll
const _look = { x: 0, y: 0, z: 0 };          // where the head is turned (the spring), offsets from rest
const _lookVel = { x: 0, y: 0, z: 0 };
const _attend = { v: 0 }, _attendVel = { v: 0 };
const LOOK_MAX_DT = 0.05; // s: a long frame (or a tab coming back) eases on rather than jumping to the target

// One step of a critically damped spring, solved exactly (stable at any frame time): s[k] toward target, v[k] its
// velocity, omega its stiffness (1/s; within 5% of a step's target after about 4.7/omega s).
function _spring(s, v, k, target, omega, dt) {
  const j0 = s[k] - target, j1 = v[k] + omega * j0, e = Math.exp(-omega * dt);
  s[k] = target + (j0 + j1 * dt) * e;
  v[k] = (v[k] - omega * j1 * dt) * e;
}
function stepLook(dt) {
  dt = Math.min(Math.max(dt || 0, 0), LOOK_MAX_DT);
  _spring(_look, _lookVel, 'x', _lookTarget.x, LOOK_SPRING, dt);
  _spring(_look, _lookVel, 'y', _lookTarget.y, LOOK_SPRING, dt);
  _spring(_look, _lookVel, 'z', _lookTarget.z, LOOK_SPRING, dt);
}
// Console: the look in degrees (right: screen right, up), where it's headed, and the attention to the cursor.
window.__headLook = {
  get status() {
    const deg = (o) => ({ right: -THREE.MathUtils.radToDeg(o.z), up: -THREE.MathUtils.radToDeg(o.x) });
    return { look: deg(_look), target: deg(_lookTarget), scroll: deg(_scrollLook), attend: _attend.v };
  },
};

// [right, up] in degrees, per .content-section in page order (home, eye candy, about, work, the empty stretch
// after it, contact); the cursor look reaches 25° at the screen's edge. It holds while a section rests and turns over the
// screen before the next one. Screen 2 and ENTERPRISE face straight on; the
// head lifts a little as the projects come and settles straight again once they've gone; contact turns a touch
// right, level (it used to dip on the way there).
const SCROLL_LOOK_POSES = [[0, 0], [0, 0], [0, 0], [0, 5], [0, 0], [5, 0]];
function sectionScrollLook() {
  const _poseTops = pageLayout().pageTop;
  const y = getCurrentScrollPosition() || 0, vh = window.innerHeight;
  const P = SCROLL_LOOK_POSES;
  let pose = P[0];
  for (let i = 1; i < Math.min(_poseTops.length, P.length); i++) {
    const end = _poseTops[i], start = Math.max(_poseTops[i - 1], end - vh);
    if (y >= end) { pose = P[i]; continue; }
    if (y > start) {
      let t = _clamp01((y - start) / Math.max(1, end - start));
      t = t * t * (3 - 2 * t);
      pose = [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t];
    }
    break;
  }
  return pose;
}

function updateScrollLook() {
  let right, up;
  if (_reduceMotionMQ?.matches && !faceRig.on) { right = 0; up = 0; }
  else {
    const [r, u] = faceRig.on ? [faceRig.view.right, faceRig.view.up] : sectionScrollLook();
    right = THREE.MathUtils.degToRad(r);
    up = THREE.MathUtils.degToRad(u);
  }
  // Same mapping as the cursor look in moveJoint(): right turns Y by -1/2.5 and Z by -1; up lowers X.
  _scrollLook.x = -up;
  _scrollLook.y = -right / 2.5;
  _scrollLook.z = -right;
  if (faceRig.on) _scrollLook.y -= THREE.MathUtils.degToRad(faceRig.view.tilt); // (the crown to screen right)
}

// --- Idle drift ---
// While the cursor rests (and always on touch devices, which have no cursor look), the head wanders a degree or
// so on slow curves that never repeat (sines at unrelated periods), so it never stands frozen. A layer added to
// the bone like the scroll look; it eases in and out over a couple of seconds, and reduced motion turns it off.
const IDLE_DRIFT_DEG = { right: 1.4, up: 0.8 };
const _idleDrift = { x: 0, y: 0, z: 0 };
let _idleDriftT = 0, _idleDriftGain = 0;
function updateIdleDrift(dt, wanted) {
  dt = Math.min(Math.max(dt || 0, 0), 0.05);
  _idleDriftT += dt;
  const target = wanted && !_reduceMotionMQ?.matches ? 1 : 0;
  _idleDriftGain += (target - _idleDriftGain) * (1 - Math.exp(-dt / 1.6));
  const t = _idleDriftT, TAU = Math.PI * 2;
  const right = IDLE_DRIFT_DEG.right * (0.6 * Math.sin(TAU * t / 11.3) + 0.4 * Math.sin(TAU * t / 17.9 + 1.3));
  const up = IDLE_DRIFT_DEG.up * (0.6 * Math.sin(TAU * t / 13.7 + 0.4) + 0.4 * Math.sin(TAU * t / 7.9 + 2.1));
  const r = THREE.MathUtils.degToRad(right) * _idleDriftGain, u = THREE.MathUtils.degToRad(up) * _idleDriftGain;
  // Same mapping as the scroll look: right turns Y by -1/2.5 and Z by -1; up lowers X.
  _idleDrift.x = -u; _idleDrift.y = -r / 2.5; _idleDrift.z = -r;
}

// --- The music ---
// While the music plays, the head nods on its beat and sways a little every two beats (headGroove.js), and the face
// takes the beats (headExpressions.js: blinks on the beat, now and then a soft look on a bar's first beat). Another
// layer on the bone like the idle drift, so the cursor look is untouched. Full where the music is full (the landing
// screens and contact), about a third behind copy, where the music is quieter too. Reduced motion: none.
const headGroove = createHeadGroove();
let _grooveSurge = false;
function updateGroove(dt) {
  const on = isAudioPlaying && analyser && dataArray && !_reduceMotionMQ?.matches && !window.__projectOverlayOpen && !faceRig.on;
  if (on) analyser.getByteFrequencyData(dataArray); // (the frame's data, if the lights or the button already read it)
  // The analyser runs ahead of the speakers by the output's latency; the frame shows about one frame late.
  const latency = audioContext ? (audioContext.outputLatency || 0) + (audioContext.baseLatency || 0) - 0.016 : 0;
  const scale = 0.35 + 0.65 * _clamp01((currentSpotlightIntensity - 0.4) / 0.6);
  const o = headGroove.update(dt, on ? dataArray : null, { scale, latency, gain: gainNode ? gainNode.gain.value : 1 });
  if (!headExpressions) return;
  headExpressions.music(o.amount);
  if (o.surge) _grooveSurge = true; // (the face answers it on the next beat)
  if (o.beat) { headExpressions.beat({ bar: o.bar, surge: _grooveSurge }); _grooveSurge = false; }
}
const _groove = headGroove.out;

// Take over from wherever the bone is (the intro leaves it at rest), with the head not yet attending to the cursor:
// it picks the cursor up on the attention's spring if it has moved lately (in place of a separate eased start).
function takeOverLook() {
  if (chin) {
    _look.x = chin.rotation.x - Math.PI / 2 - _chinBreathOffset;
    _look.y = chin.rotation.y;
    _look.z = chin.rotation.z;
  }
  _lookVel.x = _lookVel.y = _lookVel.z = 0;
  _attend.v = 0; _attendVel.v = 0;
}
function startHeadLook() {
  if (_headLookRunning) return; // (one loop: a second would step the springs twice a frame)
  _headLookRunning = true;
  takeOverLook();
  _headLookClock.getDelta();
  _headLookRAF();
}

function _headLookRAF() {
  const dt = _headLookClock.getDelta();
  const now = Date.now();

  // The cursor rests (no real move for inactivityThreshold) or has left the window: the head lets go of it.
  const inactive = (now - lastMouseMoveTime > inactivityThreshold) || _cursorAway;
  const resizing = now - _lastResizeMs < RESIZE_SETTLE_MS;

  if (typeof chin !== 'undefined' && chin) {
    const attending = !IS_TOUCH_DEVICE && !inactive && !faceRig.on;
    _spring(_attend, _attendVel, 'v', attending ? 1 : 0, attending || faceRig.on ? ATTEND_SPRING : RELEASE_SPRING,
      Math.min(Math.max(dt, 0), LOOK_MAX_DT));
    if (_attend.v < 0 || _attend.v > 1) { _attend.v = _clamp01(_attend.v); _attendVel.v = 0; }

    updateScrollLook();
    updateIdleDrift(dt, inactive && !faceRig.on);
    updateGroove(dt);
    moveJoint(mousecoords, chin, DEGREE_LIMIT, dt, _attend.v, inactive || resizing);
  }

  doBreathing();
  requestAnimationFrame(_headLookRAF);
}

// Simple breathing-only loop for touch devices (no head follow)
let _breathOnlyActive = false;
function startBreathingOnly(){
  if (_breathOnlyActive) return;
  _breathOnlyActive = true;
  takeOverLook();
  let last = performance.now();
  const loop = (now = performance.now()) => {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    // Touch: no cursor, so the target is the scroll's pose alone (the same spring as on desktop).
    updateScrollLook();
    _lookTarget.x = _scrollLook.x; _lookTarget.y = _scrollLook.y; _lookTarget.z = _scrollLook.z;
    stepLook(dt);
    updateIdleDrift(dt, !faceRig.on);
    updateGroove(dt);
    doBreathing();
    requestAnimationFrame(loop);
  };
  loop();
}

// attend: how much the head attends to the cursor (0..1); idle: the cursor rests or can't be trusted (the eyes).
function moveJoint(mouse, joint, degreeLimit, dt, attend, idle) {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  const mx = (mouse && typeof mouse.x === 'number') ? mouse.x : cx;
  const my = (mouse && typeof mouse.y === 'number') ? mouse.y : cy;

  // Apply head movement restriction smoothly tied to scroll progress in sections 2 and 3
  // Calculate progress through sections 2-3 (from 1/3 to 2/3 of total scroll)
  const scrollProgressNormalized = Math.max(0, Math.min((currentScrollProgress - 1/3) * 3, 1.0)); // Normalize 1/3-2/3 to 0-1
  // ... and loosened again as the glass goes behind the face after Work (_faceClear, handleScroll): fully where
  // contact is one column, by half where the head turns right for contact (s6Value, updateSection6Effects), which
  // keeps half of it. (Lifting it fully and then putting half back swung a head looking at a resting cursor near
  // the screen's edge some 20° out and 10° back over that stretch.) It only ever loosens on the way down.
  const kept = ONE_COLUMN.matches ? 0 : 0.5;
  const restrictionProgress = Math.max(scrollProgressNormalized * (1 - _faceClear * (1 - kept)), kept * s6Value);
  const restrictionMultiplier = 1.0 - (restrictionProgress * (1.0 - headMovementRestriction));
  const effectiveDegreeLimit = degreeLimit * restrictionMultiplier;

  // The target: the cursor's direction as far as the head attends to it, plus the scroll's pose.
  const degrees = getMouseDegrees(mx, my, effectiveDegreeLimit);
  const turn = THREE.MathUtils.degToRad(degrees.x) * attend;
  const lift = THREE.MathUtils.degToRad(degrees.y) * attend;
  _lookTarget.x = lift + _scrollLook.x;
  _lookTarget.y = -turn / 2.5 + _scrollLook.y;
  _lookTarget.z = -turn + _scrollLook.z;
  stepLook(dt);

  // For the eyes (eyeLook.js): where the cursor is, as far as the head attends to it, and how far the head still has to turn, in units of its reach
  // (toward the cursor or with the scroll: the eyes get there first either way).
  const reach = THREE.MathUtils.degToRad(DEGREE_LIMIT);
  _eyeCue.aim.x = THREE.MathUtils.clamp((mx - cx) / cx, -1, 1) * attend;
  _eyeCue.aim.y = THREE.MathUtils.clamp((my - cy) / cy, -1, 1) * attend;
  _eyeCue.lead.x = -(_lookTarget.z - _look.z) / reach;
  _eyeCue.lead.y = (_lookTarget.x - _look.x) / reach;
  _eyeCue.idle = idle;

  // The bone: its rest, the look (the spring), the breath, the idle drift and the music (updateGroove).
  joint.rotation.set(
    Math.PI / 2 + _look.x + _chinBreathOffset + _idleDrift.x + _groove.x,
    _look.y + _idleDrift.y + _groove.y,
    _look.z + _idleDrift.z + _groove.z);
}

// The face answers the visitor (headExpressions.js setTone and react), quietly:
// - holding the lasers' button: the brows draw down and the lids narrow a little (focus), from the press on, a little
//   more as the beams get hot; a blink once they are let go after a long burst;
// - the cursor on an eye or just by it (desktop): a slight squint, that eye more than the other; in about half of
//   them the other eye's brow lifts a little (a sceptical look); it eases off if the cursor rests there (the face
//   gets used to it); a quick flick right across the eyes makes it blink (at most every 9 s, headExpressions.js);
// - the page starting to move after a rest: sometimes a blink, as eyes blink with a shift of gaze;
// - arriving at Contact: a soft lift of the brows, now and then.
// Distances are in eye spacings on screen, so they hold at any size. Cost: two points projected a frame.
const EXPR_SQUINT_NEAR = 0.25, EXPR_SQUINT_FAR = 0.75; // eye spacings from an eye: full squint inside NEAR, none past FAR
const EXPR_SQUINT_OTHER = 0.6;                      // the other eye's squint, as a share of the nearer one's
const EXPR_SQUINT_RESTED = 0.35;                    // the squint's share once the cursor has rested there
const EXPR_SQUINT_BROW = 0.5;                       // chance of the other brow lifting, once per squint
const EXPR_FLINCH_SPEED = 2.2;                      // screen heights a second, across the eyes
const EXPR_SCROLL_STILL = 1.2;                      // s of a still page before a scroll can bring a blink
const _exprEyes = [new THREE.Vector3(), new THREE.Vector3()];
const _expr = {
  bones: null, mouse: { x: NaN, y: NaN }, mouseAt: 0, scroll: NaN, still: 0, held: 0, relax: false, squinting: false,
  section: -1, helloAt: 0, helloLast: -1e9,
};
function driveExpressions(dt, laserBoost) {
  // From when the head starts following the cursor (the intro's chin settle), not the intro's end: the nav's reveal
  // runs about 3 s longer, and a face that follows the cursor but ignores it reads as lag.
  if (!headExpressions || (startupActive && !allowHeadLook)) return;
  const E = _expr;
  const now = performance.now();
  const eyesBusy = laserBoost > 0.02;
  const held = eyeLasers.held;
  // Lasers: focus from the press; a blink after a burst of a second or more, once the beams have faded.
  if (held === 0 && E.held >= 1) E.relax = true;
  E.held = held;
  if (E.relax && !eyesBusy) { headExpressions.react('glance'); E.relax = false; }
  const focus = held > 0 ? 0.75 + 0.25 * eyeLasers.hot : 0;

  // The cursor at the eyes. (eyeAim.L is the character's left eye, on screen right.)
  let squintL = 0, squintR = 0;
  if (!IS_TOUCH_DEVICE && allowHeadLook && held === 0 && currentSection !== 3 && !window.__projectOverlayOpen) {
    if (E.bones) {
      const w = window.innerWidth, h = window.innerHeight;
      for (let i = 0; i < 2; i++) {
        const v = E.bones[i].getWorldPosition(_exprEyes[i]).project(camera);
        v.set((v.x + 1) * 0.5 * w, (1 - v.y) * 0.5 * h, 0);
      }
      const spacing = Math.max(20, _exprEyes[0].distanceTo(_exprEyes[1]));
      const m = mousecoords;
      const dL = Math.hypot(m.x - _exprEyes[0].x, m.y - _exprEyes[0].y) / spacing;
      const dR = Math.hypot(m.x - _exprEyes[1].x, m.y - _exprEyes[1].y) / spacing;
      const d = Math.min(dL, dR);
      const nearL = 1 - THREE.MathUtils.smoothstep(dL, EXPR_SQUINT_NEAR, EXPR_SQUINT_FAR);
      const nearR = 1 - THREE.MathUtils.smoothstep(dR, EXPR_SQUINT_NEAR, EXPR_SQUINT_FAR);
      const rested = 1 - (1 - EXPR_SQUINT_RESTED) * _clamp01((Date.now() - lastMouseMoveTime - 1500) / 2500);
      squintL = Math.max(nearL, EXPR_SQUINT_OTHER * nearR) * rested;
      squintR = Math.max(nearR, EXPR_SQUINT_OTHER * nearL) * rested;
      // Once per squint, now and then: the other eye's brow lifts.
      const near = Math.max(nearL, nearR);
      if (!E.squinting && near > 0.6) {
        E.squinting = true;
        if (Math.random() < EXPR_SQUINT_BROW) headExpressions.react(nearL > nearR ? 'browR' : 'browL');
      } else if (E.squinting && near < 0.1) E.squinting = false;
      // A flick across the eyes: the cursor's speed between its own moves (not a resize's recentring).
      if (lastMouseMoveTime !== E.mouseAt && Number.isFinite(E.mouse.x) && dt > 0) {
        const step = Math.hypot(m.x - E.mouse.x, m.y - E.mouse.y);
        if (step < 0.5 * w && step / dt > EXPR_FLINCH_SPEED * h && d < 0.6) headExpressions.react('flinch', { eyesBusy });
      }
      E.mouse.x = m.x; E.mouse.y = m.y; E.mouseAt = lastMouseMoveTime;
    }
  }
  headExpressions.setTone(focus, squintL, squintR);

  // The page starting to move after a rest.
  const y = getCurrentScrollPosition();
  if (Number.isFinite(E.scroll) && dt > 0) {
    const speed = Math.abs(y - E.scroll) / dt;
    if (speed > 0.6 * window.innerHeight) {
      if (E.still > EXPR_SCROLL_STILL && Math.random() < 0.4) headExpressions.react('glance', { eyesBusy });
      E.still = 0;
    } else if (speed < 20) E.still += dt;
  }
  E.scroll = y;

  // Arriving at Contact: a soft hello (at most every 30 s, not every time).
  if (currentSection === 5 && E.section >= 0 && E.section < 5 && now - E.helloLast > 30000 && Math.random() < 0.7) E.helloAt = now + 450;
  E.section = currentSection;
  if (E.helloAt && now >= E.helloAt) {
    E.helloAt = 0;
    if (currentSection === 5 && headExpressions.react('hello')) E.helloLast = now;
  }
}

// The cursor look's cue for the eyes, written by moveJoint (desktop, once the head follows the cursor).
const _eyeCue = { aim: { x: 0, y: 0 }, lead: { x: 0, y: 0 }, idle: true };
const _EYES_IDLE = { idle: true };

function getMouseDegrees(x, y, degreeLimit) {
  let dx = 0, dy = 0;
  const w = { x: window.innerWidth, y: window.innerHeight };
  // Clamp to window bounds so off-screen targets don't over-rotate
  const cx = Math.max(0, Math.min(w.x, x));
  const cy = Math.max(0, Math.min(w.y, y));

  if (cx <= w.x / 2) dx = ((degreeLimit * ((w.x / 2 - cx) / (w.x / 2) * 100)) / 100) * -1;
  if (cx >= w.x / 2) dx = (degreeLimit * ((cx - w.x / 2) / (w.x / 2) * 100)) / 100;
  if (cy <= w.y / 2) dy = (((degreeLimit * 0.5) * ((w.y / 2 - cy) / (w.y / 2) * 100)) / 100) * -1;
  if (cy >= w.y / 2) dy = (degreeLimit * ((cy - w.y / 2) / (w.y / 2) * 100)) / 100;

  return { x: dx, y: dy };
}

function doBreathing() {
  // Hold breathing entirely during startup sequence
  if (!allowBreathing) return;

  if (typeof leftShoulder !== 'undefined' && leftShoulder && _baseLeftShoulderY === null) {
    _baseLeftShoulderY = leftShoulder.position.y;
  }
  if (typeof rightShoulder !== 'undefined' && rightShoulder && _baseRightShoulderY === null) {
    _baseRightShoulderY = rightShoulder.position.y;
  }

  const nowMs = Date.now();
  const deltaMs = nowMs - _breathClockMs;
  _breathClockMs = nowMs;
  _breathPhase += BREATH_SPEED_MS * deltaMs;

  _shoulderGain = Math.min(1, (nowMs - _shoulderStartMs) / BREATH_EASE_IN_MS);

  // Chin breathing active when breathing is allowed
  let chinShouldBeActive = true;

  if (chinShouldBeActive) {
    if (!_chinBreathActive) {
      _chinBreathActive = true;
      _chinStartMs = nowMs;
      _chinGain = 0;
    } else if (_chinStartMs != null) {
      _chinGain = Math.min(1, (nowMs - _chinStartMs) / BREATH_EASE_IN_MS);
    }
  } else {
    _chinBreathActive = false;
    _chinGain = 0;
    _chinStartMs = null;
  }

  const shoulderOffset = Math.sin(_breathPhase + SHOULDER_PHASE) * SHOULDER_BREATH_AMPL * _shoulderGain + _groove.shoulder;
  _chinBreathOffset = Math.sin(_breathPhase) * CHIN_BREATH_AMPL_RAD * _chinGain * (1 - faceRig.hold);

  // The head's look as the body feels it: turn to screen right (+), in units of the cursor's reach.
  const dtS = Math.min(Math.max(deltaMs / 1000, 0), 0.05);
  const lookTurn = _reduceMotionMQ?.matches ? 0
    : THREE.MathUtils.clamp(-(_look.z + _idleDrift.z) / THREE.MathUtils.degToRad(DEGREE_LIMIT), -1.3, 1.3);
  _bodyLook += (lookTurn - _bodyLook) * (1 - Math.exp(-dtS / BODY_LOOK_TAU));
  _bodyYaw = THREE.MathUtils.degToRad(BODY_TURN_DEG) * _bodyLook;
  if (GLTFHead) GLTFHead.position.x = BODY_SHIFT * _bodyLook;

  if (typeof leftShoulder !== 'undefined' && leftShoulder && _baseLeftShoulderY !== null) {
    leftShoulder.position.y = _baseLeftShoulderY + shoulderOffset;
  }
  if (typeof rightShoulder !== 'undefined' && rightShoulder && _baseRightShoulderY !== null) {
    rightShoulder.position.y = _baseRightShoulderY + shoulderOffset;
  }

  // If head-follow is disabled (touch devices or head look not allowed),
  // apply the chin breathing offset directly to the chin bone rotation.
  if (chin && (IS_TOUCH_DEVICE || !allowHeadLook)) {
    const baseX = Math.PI / 2;
    chin.rotation.x = baseX + _chinBreathOffset;
    // Keep Y/Z as-is; head-follow would normally manage those when enabled.
    // Touch: no cursor look, but the head still turns with the scroll (the look's spring, startBreathingOnly).
    if (IS_TOUCH_DEVICE) {
      chin.rotation.x += _look.x + _idleDrift.x + _groove.x;
      chin.rotation.y = _look.y + _idleDrift.y + _groove.y;
      chin.rotation.z = _look.z + _idleDrift.z + _groove.z;
    }
  }
}

const clock = new THREE.Clock();

const smaaEffect = new SMAAEffect(undefined, undefined, SMAAPreset.MEDIUM);
// On touch devices we prefer crispness (higher DPR) over heavy AA; use a lighter SMAA preset
if (IS_TOUCH_DEVICE) {
  try { smaaEffect.preset = SMAAPreset.LOW; } catch {}
}

const hueSatEffect = new HueSaturationEffect({
    hue: 0.09,         // warmer tone
    saturation: -0.25    // slight vibrance
});
  
const brightnessContrastEffect = new BrightnessContrastEffect({
    brightness: -0.07,   // tweak if needed
    contrast: 0.07     // subtle punch
});

// Grain overlay from the overlay effects module
const { effect: grainEffect, pass: grainPass } = createGrainPass(camera);
// Dial down grain on phones only (not tablets), based on width breakpoints
if (IS_TOUCH_DEVICE && isPhoneWidth()) {
  try { updateGrain(grainEffect, { opacity: 0.03 }); } catch {}
}



// ---- Device heuristics & base DPR caps ----
const MAX_EFFECTIVE_DPR = 1.75; // absolute safety ceiling
function detectDeviceProfile(){
  const ua = (navigator.userAgent || '').toLowerCase();
  const isMobile = /mobi|iphone|android/.test(ua) || (matchMedia && matchMedia('(pointer:coarse)').matches);
  const isTablet = (!isMobile && /ipad|tablet/.test(ua)) || (Math.min(screen.width, screen.height) >= 768 && Math.min(screen.width, screen.height) < 1100 && (window.devicePixelRatio||1) >= 1.5);
  const isMac = /mac/.test(ua);
  const isAppleSilicon = isMac && /apple/.test(navigator.vendor || '') && ('gpu' in navigator || /arm|apple/.test(ua));
  const isM1AirLike = isAppleSilicon && (window.devicePixelRatio||1) >= 2 && Math.max(screen.width, screen.height) <= 2560;
  const largeDisplay = Math.max(screen.width || 0, screen.height || 0) >= 2560;
  const cores = navigator.hardwareConcurrency || 0;
  const dpr = window.devicePixelRatio || 1;
  const isIPhone = /iphone/.test(ua);
  const isHighEndPhone = isMobile && ((isIPhone && cores >= 6) || (cores >= 8 && dpr >= 3));
  let category = 'desktop';
  let baseCapInitial = MAX_EFFECTIVE_DPR;
  let baseCapMax = MAX_EFFECTIVE_DPR;
  if (isMobile){
    category='phone';
    if (isHighEndPhone){
      // High-end phones can sustain higher internal resolution while still >60fps
      baseCapInitial = 1.6;  // noticeably sharper
      baseCapMax = 1.7;      // allow slight headroom if performance is great
    } else {
      // Typical phones: improved starting sharpness
      baseCapInitial = 1.35;
      baseCapMax = 1.5;
    }
  }
  else if (isTablet){ category='tablet'; baseCapInitial = 1.25; baseCapMax = 1.3; }
  else if (isM1AirLike){ category='fanless'; baseCapInitial = 1.25; baseCapMax = 1.35; }
  else { // desktop
    if (largeDisplay){
      // Start conservative on large 27" 4K: similar to old logic (~1.16) but allow upgrade if ample headroom
      baseCapInitial = 1.18; // starting ceiling
      baseCapMax = 1.55;     // allow later upgrades but not full 1.75 on huge surface
    } else {
      baseCapInitial = 1.55;
      baseCapMax = 1.75;
    }
  }
  baseCapInitial = Math.min(baseCapInitial, window.devicePixelRatio || 1);
  baseCapMax = Math.min(baseCapMax, window.devicePixelRatio || 1);
  return { category, baseCapInitial, baseCapMax, baseCapCurrent: baseCapInitial, largeDisplay };
}
const __deviceProfile = detectDeviceProfile();

// Quantized DPR buckets (multipliers applied to baseCap) – descending order
// Keep buckets relatively high to avoid overly soft image on phones
// Desktop steps further down than phones: with the glass, its frost and the blur pyramid, every frame is several
// full-screen passes, so resolution is what a struggling laptop has to give.
const DPR_BUCKETS = IS_TOUCH_DEVICE ? [1.0, 0.9, 0.8] : [1.0, 0.85, 0.72, 0.6];
let _dprBucketIndex = 0; // start at full quality of current baseCapCurrent

// Effect quality tiers prioritizing subtle internal resolution drops before DPR buckets
// level 0 = best, higher = more aggressive downscale
const EFFECT_QUALITY_LEVELS = [
  { name:'Ultra', bloomScale:1.0,  reededScale:1.0 },
  { name:'High',  bloomScale:0.82, reededScale:0.9 },
  { name:'Med',   bloomScale:0.68, reededScale:0.8 },
  { name:'Low',   bloomScale:0.55, reededScale:0.7 } // reserve for very heavy scenes
];
let _effectQualityLevel = 0;

// Performance adaptation thresholds
const PERF_FPS_DROP_THRESHOLD = 55;        // trigger lowering when sustained below
const PERF_FPS_RAISE_THRESHOLD = 65;       // must be at/above this to consider raising
const PERF_DEGRADE_MIN_DURATION = 2000;    // ms of continuous low perf before degrading
const PERF_UPGRADE_MIN_DURATION = 6000;    // ms of sustained high perf before upgrading
const PERF_CHANGE_DEBOUNCE = 1300;         // ms between any two changes
// Phones settle faster, mostly during the intro, so the first scroll isn't the one that finds the limit.
const PERF_DEGRADE_MIN_DURATION_TOUCH = 1500;
const PERF_CHANGE_DEBOUNCE_TOUCH = 800;

// EMA smoothing (~1s window). We'll derive alpha dynamically per frame.
const EMA_WINDOW_SECONDS = 1.0;
let _emaFrameTime = 1/60; // start optimistic
let _lastPerfChangeTime = performance.now();
let _lowPerfAccum = 0;
let _highPerfAccum = 0;
let _lastEmaFPS = 60;

// Track canvas CSS size for re-applying on DPR changes without layout jumps
let _lastCSSW = window.innerWidth; let _lastCSSH = window.innerHeight;

// Resume/settling guard state
let _resumeGuardUntil = 0;           // time until which downscales are forbidden
let _resumeIgnoreFrames = 0;         // number of frames to ignore in EMA/scaler
let _postResumeDebounceUntil = 0;    // additional debounce window after guard

function _triggerResumeGuard(){
  const now = performance.now();
  _resumeGuardUntil = now + 4500;         // forbid downscales ~4.5s
  _resumeIgnoreFrames = 60;               // ignore first ~60 frames
  _postResumeDebounceUntil = now + 7000;  // extra debounce for a bit after
  // Reset EMA and accumulators
  _emaFrameTime = 1/60;
  _lowPerfAccum = 0; _highPerfAccum = 0;
  _lastPerfChangeTime = now; // also pushes next allowed change
}

// Hook resume-like events
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') _triggerResumeGuard();
}, { passive: true });
window.addEventListener('focus', _triggerResumeGuard, { passive: true });
window.addEventListener('pageshow', _triggerResumeGuard, { passive: true });

function applyEffectQuality(){
  const tier = EFFECT_QUALITY_LEVELS[_effectQualityLevel];
  if (!tier) return;
  // Do NOT change bloom in real time – it's perceptible. Keep bloom at its initial resolution.
  // Only adjust reeded internal resolution subtly.
  try {
    if (_reedEffect && typeof setReededResolution === 'function') {
      setReededResolution(_reedEffect, Math.floor(_lastCSSW * tier.reededScale), Math.floor(_lastCSSH * tier.reededScale));
    }
  } catch(e){ /* silent */ }
}

function currentTargetPixelRatio(){
  const base = __deviceProfile.baseCapCurrent;
  const bucketMul = DPR_BUCKETS[_dprBucketIndex] || 1.0;
  return Math.min(base * bucketMul, MAX_EFFECTIVE_DPR, window.devicePixelRatio || 1);
}

function _applyRendererPixelRatio(){
  const pr = currentTargetPixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(_lastCSSW, _lastCSSH, false);
  composer.setSize(_lastCSSW, _lastCSSH);
  const epr = pr; // effective pixel ratio used
  resizeRendererAndComposer._epr = pr;
  applyEffectQuality();
  // Pixel budget check (in case baseCapCurrent changed before this call)
  if (typeof enforcePixelBudget === 'function') enforcePixelBudget();
}

// Replace old computation function (kept name for legacy calls)
function computeEffectivePixelRatio(){
  return currentTargetPixelRatio();
}

function _effectiveDebounceMs(now){
  return (IS_TOUCH_DEVICE ? PERF_CHANGE_DEBOUNCE_TOUCH : PERF_CHANGE_DEBOUNCE) + (now < _postResumeDebounceUntil ? 700 : 0);
}

function attemptDegrade(now){
  if (now < _resumeGuardUntil) return; // downscales forbidden during guard
  if (now - _lastPerfChangeTime < _effectiveDebounceMs(now)) return;
  // Straight to resolution. (The effect tiers only change a uniform the glass sizes its reeds by, not what a frame
  // costs: stepping through them first kept a struggling laptop at full resolution for ~16s, and "Low" cost the
  // same as "Ultra". They stay for __perfDebug.forceTier.)
  if (false){
    const prevTier = EFFECT_QUALITY_LEVELS[_effectQualityLevel].name;
    _effectQualityLevel++;
    const newTier = EFFECT_QUALITY_LEVELS[_effectQualityLevel].name;
    applyEffectQuality();
  _lastPerfChangeTime = now;
  window.__perfDebug && console.log('[Perf] Degraded effect tier ->', newTier);
  if (typeof _logChange === 'function') _logChange('Tier ↓', prevTier, newTier, `EMA ${_lastEmaFPS.toFixed(1)} < ${PERF_FPS_DROP_THRESHOLD} for ${PERF_DEGRADE_MIN_DURATION}ms`);
    return;
  }
  // Then drop DPR bucket (if possible)
  if (_dprBucketIndex < DPR_BUCKETS.length - 1){
    const prevB = DPR_BUCKETS[_dprBucketIndex];
    _dprBucketIndex++;
    const newB = DPR_BUCKETS[_dprBucketIndex];
    _applyRendererPixelRatio();
  _lastPerfChangeTime = now;
  window.__perfDebug && console.log('[Perf] Dropped DPR bucket ->', newB);
  if (typeof _logChange === 'function') _logChange('Bucket ↓', String(prevB), String(newB), `EMA ${_lastEmaFPS.toFixed(1)} < ${PERF_FPS_DROP_THRESHOLD} for ${PERF_DEGRADE_MIN_DURATION}ms`);
  }
}

// Pixel budget: cap internal pixel count to avoid needless GPU usage on large 4K monitors
const PIXEL_BUDGET = 9_000_000; // ~ between 1440p@1.5x and 4K@1.0x
function enforcePixelBudget(){
  let pr = currentTargetPixelRatio();
  let internalPixels = _lastCSSW * _lastCSSH * pr * pr;
  let changed = false;
  while (internalPixels > PIXEL_BUDGET && (_dprBucketIndex < DPR_BUCKETS.length - 1)){
    _dprBucketIndex++; // drop bucket
    pr = currentTargetPixelRatio();
    internalPixels = _lastCSSW * _lastCSSH * pr * pr;
    changed = true;
  }
  if (changed) {
    _applyRendererPixelRatio();
    window.__perfDebug && console.log('[Perf] Enforced pixel budget, DPR bucket now', DPR_BUCKETS[_dprBucketIndex]);
    if (typeof _logChange === 'function') _logChange('Budget', '-', String(DPR_BUCKETS[_dprBucketIndex]), `>${(PIXEL_BUDGET/1e6).toFixed(1)} MP framebuffer`);
  }
}

function attemptUpgrade(now){
  if (now - _lastPerfChangeTime < _effectiveDebounceMs(now)) return;
  // Prefer restoring DPR first (visual crispness) if we've lowered it
  if (_dprBucketIndex > 0){
    const prevB = DPR_BUCKETS[_dprBucketIndex];
    _dprBucketIndex--;
    const newB = DPR_BUCKETS[_dprBucketIndex];
    _applyRendererPixelRatio();
  _lastPerfChangeTime = now;
  window.__perfDebug && console.log('[Perf] Raised DPR bucket ->', newB);
    if (typeof _logChange === 'function') _logChange('Bucket ↑', String(prevB), String(newB), `EMA ${_lastEmaFPS.toFixed(1)} ≥ ${PERF_FPS_RAISE_THRESHOLD} for ${PERF_UPGRADE_MIN_DURATION}ms`);
    return;
  }
  // Then restore effect quality
  if (_effectQualityLevel > 0){
    const prevTier = EFFECT_QUALITY_LEVELS[_effectQualityLevel].name;
    _effectQualityLevel--;
    const newTier = EFFECT_QUALITY_LEVELS[_effectQualityLevel].name;
    applyEffectQuality();
  _lastPerfChangeTime = now;
  window.__perfDebug && console.log('[Perf] Upgraded effect tier ->', newTier);
    if (typeof _logChange === 'function') _logChange('Tier ↑', prevTier, newTier, `EMA ${(_lastEmaFPS).toFixed(1)} ≥ ${PERF_FPS_RAISE_THRESHOLD} for ${PERF_UPGRADE_MIN_DURATION}ms`);
    return;
  }
  // Finally, if everything is maxed and we are still very healthy, allow raising baseCapCurrent slightly (for desktops only)
  if (__deviceProfile.category === 'desktop' && __deviceProfile.baseCapCurrent < __deviceProfile.baseCapMax){
    const prev = __deviceProfile.baseCapCurrent;
    __deviceProfile.baseCapCurrent = Math.min(__deviceProfile.baseCapMax, __deviceProfile.baseCapCurrent + 0.1);
    _applyRendererPixelRatio();
  _lastPerfChangeTime = now;
  window.__perfDebug && console.log('[Perf] Increased desktop baseCapCurrent ->', __deviceProfile.baseCapCurrent.toFixed(2));
  if (typeof _logChange === 'function') _logChange('Desktop baseCap ↑', prev.toFixed(2), __deviceProfile.baseCapCurrent.toFixed(2), '');
  }
}

// A resolution change resizes the canvas and reallocates every render target, which costs a visible hitch. Made
// mid-scroll, it landed in the middle of the motion (and on a 120 Hz screen it could step down in a busy stretch
// and back up in a calm one). So a change decided while the page moves waits until the scroll has been still
// for SCROLL_IDLE_MS. And behind Work's veil the frame rate is the cards' and the veil's, not the scene's, so
// it isn't measured there at all.
const SCROLL_IDLE_MS = 500;
let _perfLastScrollY = 0, _perfLastScrollMoveAt = 0, _perfPending = 0; // _perfPending: -1 lower, +1 raise
let _veilEl = null;
function _sceneVeiled() {
  const v = _veilEl && _veilEl.isConnected ? _veilEl : (_veilEl = document.querySelector('#blinds-overlay .veil'));
  return !!v && v.style.visibility === 'visible';
}

function perfAdaptiveUpdate(delta){
  // delta already in seconds
  const now = performance.now();
  {
    const y = getCurrentScrollPosition() || 0;
    if (y !== _perfLastScrollY) { _perfLastScrollY = y; _perfLastScrollMoveAt = now; }
  }
  const scrolling = now - _perfLastScrollMoveAt < SCROLL_IDLE_MS;
  if (_perfPending && !scrolling) {
    const dir = _perfPending; _perfPending = 0;
    if (dir < 0) attemptDegrade(now); else attemptUpgrade(now);
  }
  if (_sceneVeiled()) { _lowPerfAccum = 0; _highPerfAccum = 0; return; }
  const alpha = 1 - Math.exp(-delta / EMA_WINDOW_SECONDS); // continuous-time EMA
  const frameTime = delta; // seconds
  // Ignore the first ~N frames after resume: keep EMA stable and skip actions
  if (_resumeIgnoreFrames > 0){
    _resumeIgnoreFrames--;
    // keep EMA as-is; also keep debug updated
    if (window.__perfDebug){
      window.__perfDebug.resumeGuardMs = Math.max(0, _resumeGuardUntil - now);
      window.__perfDebug.ignoreFrames = _resumeIgnoreFrames;
    }
    return;
  }

  _emaFrameTime = _emaFrameTime + alpha * (frameTime - _emaFrameTime);
  const emaFPS = 1 / _emaFrameTime;
  _lastEmaFPS = emaFPS;

  if (emaFPS < PERF_FPS_DROP_THRESHOLD){
    _lowPerfAccum += delta * 1000; // ms
    _highPerfAccum = 0;
    if (_lowPerfAccum >= (IS_TOUCH_DEVICE ? PERF_DEGRADE_MIN_DURATION_TOUCH : PERF_DEGRADE_MIN_DURATION)){
      if (scrolling) _perfPending = -1; else attemptDegrade(now);
      _lowPerfAccum = 0; // reset after change
    }
  } else if (emaFPS >= PERF_FPS_RAISE_THRESHOLD){
    _highPerfAccum += delta * 1000; // ms
    _lowPerfAccum = 0;
  if (_highPerfAccum >= PERF_UPGRADE_MIN_DURATION){
      if (scrolling) _perfPending = 1; else attemptUpgrade(now);
      _highPerfAccum = 0;
    }
  } else {
    // In middle band – decay accumulators gently to require sustained trends
    _lowPerfAccum = Math.max(0, _lowPerfAccum - delta * 400);
    _highPerfAccum = Math.max(0, _highPerfAccum - delta * 400);
  }
  // Optional debug hook
  if (window.__perfDebug){
    window.__perfDebug.emaFPS = emaFPS.toFixed(1);
    window.__perfDebug.bucket = DPR_BUCKETS[_dprBucketIndex];
    window.__perfDebug.effectTier = EFFECT_QUALITY_LEVELS[_effectQualityLevel].name;
  window.__perfDebug.baseCapCurrent = __deviceProfile.baseCapCurrent;
  window.__perfDebug.resumeGuardMs = Math.max(0, _resumeGuardUntil - now);
  window.__perfDebug.ignoreFrames = _resumeIgnoreFrames;
  }
  // Update HUD
  _initPerfHUD();
  _updatePerfHUD(150);
}

// Performance HUD update tracking
let _perfHUDLastUpdate = 0;

function _initPerfHUD(){
  // Show performance HUD element
  const perfHud = document.querySelector('.performance-hud');
  if (perfHud) {
    // Defer showing until after startup so GSAP can animate it in
    if (!startupActive) {
      perfHud.classList.add('is-visible');
    }

    // Inject details container if missing
    if (!perfHud.querySelector('.performance-hud__details')) {
      const details = document.createElement('div');
      details.className = 'performance-hud__details';
      details.style.opacity = '0';
      details.style.display = 'none';
      details.innerHTML = '';
      perfHud.appendChild(details);
    }

    // Make HUD clickable with magnetic behavior if cursor system present
    const content = perfHud.querySelector('.performance-hud__content');
    if (content && !content.hasAttribute('data-magnetic')) {
      content.setAttribute('data-magnetic','');
      content.style.cursor = 'pointer';
    }

    // Toggle logic only bound once
    if (!perfHud._toggleBound) {
      perfHud._detailsVisible = false;
      perfHud.addEventListener('click', () => {
        const detailsEl = perfHud.querySelector('.performance-hud__details');
        if (!detailsEl) return;
        perfHud._detailsVisible = !perfHud._detailsVisible;
        if (perfHud._detailsVisible) {
          // Populate nerdy stats (snapshot from window.__perfDebug)
          const dbg = window.__perfDebug || {};
          const lines = [
            `Frame Rate: ${dbg.emaFPS ? parseFloat(dbg.emaFPS).toFixed(2) : '—'} FPS`,
            `Display Pixel Ratio: ${dbg.bucket ?? '—'}`,
            `Quality Level: ${dbg.effectTier ?? '—'}`,
            `Performance Cap: ${(dbg.baseCapCurrent ? parseFloat(dbg.baseCapCurrent).toFixed(2) : '—')}`,
            `Resume Delay: ${dbg.resumeGuardMs ? parseFloat(dbg.resumeGuardMs).toFixed(2) : 0}ms`,
            `Wake Frames Ignored: ${dbg.ignoreFrames ? parseFloat(dbg.ignoreFrames).toFixed(2) : 0}`,
            `Target Pixel Ratio: ${typeof currentTargetPixelRatio === 'function' ? currentTargetPixelRatio().toFixed(2) : '—'}`
          ];
          detailsEl.innerHTML = lines.map(l => `<div>${l}</div>`).join('');
          detailsEl.style.display = 'block';
          gsap.fromTo(detailsEl, { autoAlpha: 0, y: -6 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power2.out' });
          gsap.to(content, { backgroundColor: 'rgba(255,255,255,0.06)', duration: 0.3, ease: 'power2.out' });
        } else {
          gsap.to(detailsEl, { autoAlpha: 0, y: -6, duration: 0.35, ease: 'power2.in', onComplete: () => {
            detailsEl.style.display = 'none';
            detailsEl.innerHTML = '';
          }});
          gsap.to(content, { backgroundColor: 'transparent', duration: 0.3, ease: 'power2.in' });
        }
      });
      perfHud._toggleBound = true;
    }
  }
}

function _updatePerfHUD(throttleMs = 150){
  const now = performance.now();
  if ((now - _perfHUDLastUpdate) < throttleMs) return;
  _perfHUDLastUpdate = now;
  
  // Update FPS value
  const fpsFPS = document.getElementById('perf-fps');
  if (fpsFPS && _lastEmaFPS && isFinite(_lastEmaFPS)) {
    fpsFPS.textContent = _lastEmaFPS.toFixed(0);
  }
  
  // Update Tier value
  const perfTier = document.getElementById('perf-tier');
  if (perfTier && typeof _effectQualityLevel === 'number') {
    perfTier.textContent = EFFECT_QUALITY_LEVELS[_effectQualityLevel].name;
  }

  // If details panel is open, refresh its contents live
  const perfHud = document.querySelector('.performance-hud');
  if (perfHud && perfHud._detailsVisible) {
    const detailsEl = perfHud.querySelector('.performance-hud__details');
    if (detailsEl) {
      const dbg = window.__perfDebug || {};
      const lines = [
        `Frame Rate: ${dbg.emaFPS ? parseFloat(dbg.emaFPS).toFixed(2) : '—'} FPS`,
        `Display Pixel Ratio: ${dbg.bucket ?? '—'}`,
        `Quality Level: ${dbg.effectTier ?? '—'}`,
        `Performance Cap: ${(dbg.baseCapCurrent ? parseFloat(dbg.baseCapCurrent).toFixed(2) : '—')}`,
        `Resume Delay: ${dbg.resumeGuardMs ? parseFloat(dbg.resumeGuardMs).toFixed(2) : 0}ms`,
        `Wake Frames Ignored: ${dbg.ignoreFrames ? parseFloat(dbg.ignoreFrames).toFixed(2) : 0}`,
        `Target Pixel Ratio: ${typeof currentTargetPixelRatio === 'function' ? currentTargetPixelRatio().toFixed(2) : '—'}`
      ];
      detailsEl.innerHTML = lines.map(l => `<div>${l}</div>`).join('');
    }
  }
}

function _logChange(kind, from, to, reason){
  // Console logging only for performance changes
  window.__perfDebug && console.log(`[Perf] ${kind}: ${from} → ${to} ${reason ? `(${reason})` : ''}`);
}

// Expose debug controls
window.__perfDebug = {
  get status(){ return { dpr: currentTargetPixelRatio(), bucket: DPR_BUCKETS[_dprBucketIndex], tier: EFFECT_QUALITY_LEVELS[_effectQualityLevel].name, baseCapCurrent: __deviceProfile.baseCapCurrent, baseCapMax: __deviceProfile.baseCapMax }; },
  forceBucket(i){ _dprBucketIndex = Math.min(Math.max(0,i), DPR_BUCKETS.length-1); _applyRendererPixelRatio(); },
  forceTier(i){ _effectQualityLevel = Math.min(Math.max(0,i), EFFECT_QUALITY_LEVELS.length-1); applyEffectQuality(); },
  setBaseCap(v){ __deviceProfile.baseCapCurrent = Math.min(Math.max(0.5, v), __deviceProfile.baseCapMax); _applyRendererPixelRatio(); },
  emaFPS: 60,
  bucket: 1.0,
  effectTier: 'Ultra'
};

function updateOrthoFrustum(cam, aspect) {
  // Base values
  let size = frustumSize;
  let heightOffset = frustumHeight;

  // Orientation check
  const vw = window.visualViewport ? Math.floor(window.visualViewport.width)  : window.innerWidth;
  const vh = window.visualViewport ? Math.floor(window.visualViewport.height) : window.innerHeight;
  const isPortrait = vh >= vw;

  // Device-responsive tweaks
  if (isPortrait) {
    // Breakpoints: Phones (portrait) if width < 450px, otherwise tablet
    const isPhonePortrait = vw < 450;
    if (isPhonePortrait) {
      // Phones (portrait): zoom out a bit more and nudge scene up
      size = frustumSize * 1.5; // Decrease multiplier to increase zoom
      heightOffset = frustumHeight - 6.5; // Subtract with higher number to move scene up
    } else {
      // Tablets (portrait): zoom out a bit, keep height offset as-is
      size = frustumSize * 1.4;
      heightOffset = frustumHeight;
    }
  }

  cam.left   = -size * aspect / 2;
  cam.right  =  size * aspect / 2;
  cam.top    =  size + heightOffset;
  cam.bottom =  heightOffset;
  cam.updateProjectionMatrix();

  // Update the bottom cover plane based on how much we shifted the scene up
  // Cover height equals the vertical offset applied (frustumHeight - heightOffset).
  // Keep it confined to the bottom area so it only slightly overlaps the model's bottom edge.
  const coverHeight = Math.max(0, frustumHeight - heightOffset);
  updateBottomCoverPlane(coverHeight);
}

function setCanvasCSSSize(canvas, w, h) {
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
}

function resizeRendererAndComposer(renderer, composer, w, h) {
  _lastCSSW = w; _lastCSSH = h;
  _applyRendererPixelRatio(); // centralizes pixel ratio + dependent sizes
  enforcePixelBudget();
}

let resizeRAF = 0;
function handleResize() {
  if (resizeRAF) return;
  resizeRAF = requestAnimationFrame(() => {
    resizeRAF = 0;

    const vw = window.visualViewport ? Math.floor(window.visualViewport.width)  : window.innerWidth;
    const vh = window.visualViewport ? Math.floor(window.visualViewport.height) : window.innerHeight;

    // On portrait phones, oversize canvas height by ~15% to cover small viewport height increases
    const isPortrait = vh >= vw;
    const isPhonePortrait = isPortrait && vw < 500;
    const cssH = isPhonePortrait ? Math.floor(vh * 1.15) : vh;

    if (theCanvas) setCanvasCSSSize(theCanvas, vw, cssH);

    const aspect = vw / cssH;
    updateOrthoFrustum(camera, aspect);

  resizeRendererAndComposer(renderer, composer, vw, cssH);
  if (_reedEffect) setReededResolution(_reedEffect, vw, cssH);
  // Resize depth RT if present
  if (animate._depthRT) animate._depthRT.setSize(vw, cssH);
    // Fit gradient background to the frustum
    positionGradientBackgroundFromFrustum();
  });
}

if (IS_TOUCH_DEVICE) {
  // On touch devices: only handle orientation changes (avoid frequent viewport-height jitter resizes)
  window.addEventListener('orientationchange', handleResize, { passive: true });
} else {
  // On non-touch: respond to full resize and visualViewport changes
  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('orientationchange', handleResize, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleResize, { passive: true });
  }
}

// Handle scroll to gradually apply reeded glass effect
let currentSection = 0;
let currentScrollProgress = 0;
let baseExposure = 1.0; // Store the base exposure value
let scrollRefractionMultiplier = 3.0; // Configurable refraction multiplier
let headMovementRestriction = 0.16; // 10% of normal movement when scrolling
let baseEyeIntensity = 6.0; // Store the base eye emissive intensity
let baseSaturation = -0.25; // Store the base saturation value
let targetMusicVolume = 0.25; // Target music volume based on scroll section
let currentMusicVolume = 0.25; // Current smoothly-interpolated music volume
let targetVisualizerRange = 1.0; // Target visualizer range multiplier (1.0 = full range, 0.6 = 60% range)
let currentVisualizerRange = 1.0; // Current smoothly-interpolated visualizer range
let targetSpotlightIntensity = 1.0; // Spotlight intensity multiplier (1.0 = full, 0.4 = reduced)
let currentSpotlightIntensity = 1.0; // Current smoothly-interpolated spotlight intensity

// Update music volume based on current section
function updateMusicVolumeForSection(section) {
  // Sections 0-1 and section 6: normal volume (0.45), full visualizer range (1.0), and full spotlight intensity
  // Sections 2-5: reduced volume (0.12), reduced visualizer range (0.6), and reduced spotlight intensity to 40%
  if (section <= 1 || section === 5) { // section 5 is section 6 (0-indexed)
    targetMusicVolume = 0.45; // Normal volume
    targetVisualizerRange = 1.0;
    targetSpotlightIntensity = 1.0; // Full spotlight intensity
  } else {
    targetMusicVolume = 0.4 * 0.3; // 0.12 total
    targetVisualizerRange = 0.6; // 60% of normal range
    targetSpotlightIntensity = 0.4; // Reduce spotlight intensity to 40%
  }
}

// Smoothly interpolate and apply music volume
function applyMusicVolumeSmoothing() {
  if (!audioContext || !gainNode) return;
  
  // Effective target respects play/pause override
  const desired = Math.max(0, Math.min(1, (volumeOverride ?? targetMusicVolume)));
  const now = audioContext.currentTime;
  try {
    // Use exponential smoothing toward the target; calling each frame is fine.
    gainNode.gain.setTargetAtTime(desired, now, VOLUME_SMOOTH_TC);
  } catch {}
}

// Smoothly interpolate and apply visualizer range
function applyVisualizerRangeSmoothing() {
  // Smooth interpolation: lerp current toward target with a time constant
  const lerpFactor = 0.08; // Smooth transition over ~1 second
  currentVisualizerRange += (targetVisualizerRange - currentVisualizerRange) * lerpFactor;
}

// Smoothly interpolate and apply spotlight intensity
function applySpotlightIntensitySmoothing() {
  // Smooth interpolation: lerp current toward target with a time constant
  const lerpFactor = 0.08; // Smooth transition over ~1 second
  currentSpotlightIntensity += (targetSpotlightIntensity - currentSpotlightIntensity) * lerpFactor;
}

// Update saturation based on scroll progress
function updateSaturationForScroll(scrollProgress) {
  if (!hueSatEffect) return;
  
  // Reduce saturation further when scrolled (more desaturated)
  // Base saturation: -0.25, Target when scrolled: -0.8 (much more desaturated)
  const targetSaturation = baseSaturation - (scrollProgress * 0.0); // Reduces saturation by 0.30 when fully scrolled
  hueSatEffect.saturation = _themeMix(targetSaturation, 0); // none in light mode (applySceneTheme)
}

// Compute exposure as a smooth function across part 2 -> 3
// 0.0-0.5: keep baseExposure; 0.5-1.0: smoothly lerp to darker exposure
function computeExposureForScroll(scrollProgress) {
  // Keep exposure constant throughout scrolling
  return baseExposure;
}

// Determine glass effect configuration based on scroll progress
// Helper to get current scroll position from either smooth scroll or window.scrollY
function getCurrentScrollPosition() {
  return window.smoothScroll?.scrollCurrent ?? window.scrollY;
}

// How frosted the glass is, by where the page is (scroll progress: 0 top, 1/3 screen 2, 2/3 screen 3, 1 beyond).
// Light on the landing screen, where the head and its hair are the subject and the reeds should stay crisp;
// deeper behind BEYOND PRETTY, so the words stand off the background; deepest where the glass covers the face
// behind screen 3's copy, so it reads calm. Each stretch eases in and out, so the frost holds while a screen rests.
const FROST_KEYS = [[0, 0.16], [1 / 3, 0.4], [2 / 3, 0.58], [1, 0.62]];
function frostForScroll(p) {
  for (let i = 1; i < FROST_KEYS.length; i++) {
    const [p0, f0] = FROST_KEYS[i - 1], [p1, f1] = FROST_KEYS[i];
    if (p <= p1) {
      const t = _clamp01((p - p0) / (p1 - p0));
      return f0 + (f1 - f0) * t * t * (3 - 2 * t);
    }
  }
  return FROST_KEYS[FROST_KEYS.length - 1][1];
}

// The reeds' width breathes with the page: × this, per .content-section in order through Work (home, eye candy,
// about, work). A little wider behind EYE CANDY and BEYOND PRETTY, back to the landing screen's for the copy of
// screen 3, and a touch finer on the way into Work (as its veil rises). It holds while a section rests and changes
// over the scroll between two (eased), so the glass seems to settle into each screen rather than switch.
// After Work (afterWorkTimeline) the reeds widen as the glass goes behind the face, and keep widening, ever more
// slowly, until they come to rest just before the end of the page: by FLUTE_TAIL in all.
const FLUTE_SCALES = [1.0, 1.22, 1.0, 0.92];
const FLUTE_TAIL = 0.32;
function fluteScaleForScroll(y, L, vh, T) {
  if (T && y > T.leave) {
    const s = _clamp01((y - T.leave) / Math.max(1, T.end - T.leave));
    const r = (T.behind - T.leave) / Math.max(1, T.end - T.leave); // the move behind the face, as a part of it
    // Eases in, then slows all the way to the end (a cubic ease-out): about two thirds of the change while the
    // glass leaves the face, the rest over contact.
    const f = (1 - Math.pow(1 - s, 3)) * _smooth(0, Math.max(1e-3, 0.5 * r), s);
    return FLUTE_SCALES[FLUTE_SCALES.length - 1] + FLUTE_TAIL * f;
  }
  let prev = null;
  for (let i = 0; i < L.n && i < FLUTE_SCALES.length; i++) {
    const top = L.top[i], last = top + Math.max(0, L.height[i] - vh);
    const v = FLUTE_SCALES[i];
    if (prev && y < top) {
      const t = _clamp01((y - prev.at) / Math.max(1, top - prev.at));
      return prev.v + (v - prev.v) * t * t * (3 - 2 * t);
    }
    if (y <= last) return v;
    prev = { at: last, v };
  }
  return prev ? prev.v : 1;
}

function getGlassModeForProgress(scrollProgress) {
  // Phones and portrait tablets (layout.js WHOLE_GLASS): the pane is whole (uWhole, no split), coming up on the way into
  // screen 3 like the split one. The shader eases it (smoothstep).
  if (WHOLE_GLASS.matches) {
    const t = _clamp01((scrollProgress - 1/3) * 3);
    return { splitScreen: t > 0, boundary: 0.5, effectProgress: t, rightSideProgress: 1.0 };
  }
  if (scrollProgress <= 1/3) {
    // First third: transitioning from page 1 to page 2
    // No glass effect yet
    return {
      splitScreen: false,
      boundary: 0.5,
      effectProgress: 0.0,
      rightSideProgress: 0.0
    };
  } else if (scrollProgress <= 2/3) {
    // Second third: transitioning from page 2 to page 3
    // Left side gets glass effect
    const localProgress = (scrollProgress - 1/3) * 3.0; // Normalize to 0-1 for this transition
    return {
      splitScreen: true,
      boundary: 0.5, // Split at 50% (left half gets effect)
      effectProgress: localProgress,
      rightSideProgress: 0.0 // Right side has no effect yet
    };
  } else {
    // Final third: transitioning from page 3 to page 4
    // Right side gradually gets glass effect while left side maintains full effect
    const localProgress = (scrollProgress - 2/3) * 3.0; // Normalize to 0-1 for this transition
    return {
      splitScreen: true, // Keep split-screen mode
      boundary: 0.5, // Keep boundary at 50%
      effectProgress: 1.0, // Left side maintains full effect
      rightSideProgress: localProgress // Right side gradually gets effect
    };
  }
}

// Initialize effects based on current scroll position (for page reloads)
function initializeScrollEffectsFromCurrentPosition() {
  const scrollY = getCurrentScrollPosition();
  const sectionHeight = window.innerHeight;
  const totalSections = 4; // Now we have 4 sections
  const scrollProgress = Math.min(scrollY / (sectionHeight * (totalSections - 1)), 1.0); // Normalize to 0-1 across all sections
  
  // Set the current scroll progress and section
  currentScrollProgress = scrollProgress;
  currentSection = Math.round(scrollY / sectionHeight);
  
  // Determine glass effect mode based on section
  const glassModeConfig = getGlassModeForProgress(scrollProgress);
  
  // Apply effects immediately without animation to match scroll position
  if (_reedEffect) {
    setReededScrollProgress(_reedEffect, glassModeConfig.effectProgress);
    setReededScrollRefractionMultiplier(_reedEffect, scrollRefractionMultiplier);
    setReededSplitScreenMode(_reedEffect, glassModeConfig.splitScreen, glassModeConfig.boundary, glassModeConfig.rightSideProgress);
  }
  
  // Update gradient colors for scroll position
  updateGradientColorsForScroll(scrollProgress);
  
  // Update saturation for scroll position
  updateSaturationForScroll(scrollProgress);
  
  // baseExposure should always remain at the original value
  baseExposure = 1.0;
  
  // Note: Initial exposure will be set correctly by the startup sequence based on currentScrollProgress
  
  // Exposure remains constant throughout scrolling
}

function updateReededGlassProgress(progress) {
  if (_reedEffect) {
    setReededScrollProgress(_reedEffect, progress);
    // Update refraction multiplier
    setReededScrollRefractionMultiplier(_reedEffect, scrollRefractionMultiplier);
  }
  // Note: Exposure is now handled directly in scroll handlers for better timing
}

// From the end of Work to the end of the page (scroll positions, px). The empty stretch after Work (section 4 in
// DOM order, .content-section--interlude) is where the glass leaves the face:
// - The head comes back into focus as the stretch's top passes the middle of the screen (index.js), and Work's
//   veil lifts with it; the glass still covers the face, as it did behind About's copy, until the drawings of big
//   cats (the end of Work) are mostly gone: their bottom edge 0.4 of a screen from the top of the screen
//   (leave; without them, the stretch's top 0.45 of a screen from the top).
// - It then moves behind the face (uPaneBehind, which blends: the face comes clear of the reeds as through
//   a pane drawn back) and the reeds widen (fluteScaleForScroll), by behind. The head's follow of the cursor is
//   freed as it goes (_faceClear, in moveJoint).
// - Over the latter part of that and a little after (landingFrom..landingTo), the glass turns into the landing
//   screen's (clear down the middle), which contact keeps. The head turns for contact with the scroll, from
//   just before LET'S TALK comes into view (updateSection6Effects).
// - end: just before the bottom of the page, where the reeds stop widening.
function afterWorkTimeline(L, vh) {
  const top = L.top[4];
  const leave = Number.isFinite(L.catsBottom) ? L.catsBottom - 0.4 * vh : top - 0.45 * vh;
  // The move behind the face: shorter on phones, where the stretch is too (styles.css, .content-section--interlude).
  // The stretch's height is set so that contact's LET'S TALK comes up as the glass settles (landingTo).
  const behind = leave + (window.innerWidth <= 768 ? 0.3 : 0.7) * vh;
  const last = L.n - 1;
  const pageEnd = L.top[last] + L.height[last] - vh;
  return {
    leave, behind,
    landingFrom: leave + 0.6 * (behind - leave),
    landingTo: behind + 0.25 * vh,
    end: Math.max(behind + 0.5 * vh, pageEnd - 0.05 * vh),
  };
}
// How far the glass has gone behind the face after Work (0 covering it .. 1 behind it): the cursor look's
// restriction lifts with it (moveJoint).
let _faceClear = 0;

// The iridescent light of section 2 (iridescence.js): where its two edges are on the screen, from the scroll.
// - Coming in, its leading edge climbs from below the screen as section 2's top edge comes into view, quicker than the
//   page, and is off the top just before the section is in place.
// - Going out, the dark follows it up from below: from just after section 3 comes into view until it is about four
//   fifths of the way up, so ENTERPRISE's red type lands on dark.
// - shift: how far the room's sky has been carried up (its colours move with the light's edges, so each edge meets
//   the dark room in its own colours: the night's navy above, the floor's embers below).
const IRID_EDGE = { soft: 0.2, inFrom: -0.27, inAt: -0.98, inSpeed: 1.8, outFrom: -0.36, outAt: 0.02, outSpeed: 2.15, sky: 0.9 };
const _iridZone = { top: -1, bottom: -1, soft: 0.2, shift: -1, share: 0, full: false, none: true };
function updateIridZone() {
  const Z = _iridZone, E = IRID_EDGE;
  const L = pageLayout(), vh = window.innerHeight || 1, y = getCurrentScrollPosition() || 0;
  if (L.n < 3) { Z.none = true; Z.full = false; Z.share = 0; return Z; }
  const sIn = (y - L.top[1]) / vh;           // -1 as section 2 comes into view .. 0 in place
  const sOut = (y - (L.top[2] - vh)) / vh;   // 0 as section 3 comes into view .. 1 in place
  const top = E.inFrom + (sIn - E.inAt) * E.inSpeed, bottom = E.outFrom + (sOut - E.outAt) * E.outSpeed;
  // On the canvas, which can be taller than the screen (portrait phones: handleResize).
  const k = vh / Math.max(1, _lastCSSH || vh);
  const at = (h) => 1 - (1 - h) * k;
  Z.soft = E.soft * k;
  Z.top = at(top); Z.bottom = at(bottom);
  Z.shift = k * E.sky * (sIn < 0 ? Math.max(-1.1, sIn) : Math.min(1.1, Math.max(0, sOut)));
  // Off the screen for good (the margins: the edges' unevenness, their dome and the metal's lag, iridZoneAt, IRID_LAG).
  Z.full = top - E.soft > 1.2 && bottom + E.soft < -0.1;
  Z.none = top + E.soft < -0.07 || bottom - E.soft > 1.3;
  const mid = at(0.5);
  Z.share = Z.none ? 0 : Z.full ? 1 : (1 - _smooth(Z.top - Z.soft, Z.top + Z.soft, mid)) * _smooth(Z.bottom - Z.soft, Z.bottom + Z.soft, mid);
  return Z;
}

function handleScroll() {
  const scrollY = getCurrentScrollPosition();
  
  // Section positions (cached: see pageLayout)
  const L = pageLayout();
  if (L.n < 6) return;
  
  // Calculate actual section boundaries (we now have 6 sections)
  const section1End = L.top[0] + L.height[0];
  const section2End = L.top[1] + L.height[1];
  const section3Start = L.top[2];
  const section3End = L.top[2] + L.height[2];
  const section4End = L.top[3] + L.height[3];
  const section5End = L.top[4] + L.height[4];
  
  // Determine scroll progress based on actual section positions
  // We maintain the original 0-1 range for sections 1-4, then extend for sections 5-6
  let scrollProgress = 0;
  
  if (scrollY <= section1End) {
    // Section 1 -> 2 transition (0 to 1/3)
    scrollProgress = (scrollY / section1End) * (1/3);
  } else if (scrollY <= section2End) {
    // Section 2 -> 3 transition (1/3 to 2/3)
    const progressInSection2 = (scrollY - section1End) / (section2End - section1End);
    scrollProgress = (1/3) + (progressInSection2 * (1/3));
  } else if (scrollY <= section3End) {
    // Within section 3 - keep at 2/3 until near the end
    // Only start the transition to section 4 in the last 100vh of section 3
    const transitionZoneHeight = Math.min(window.innerHeight, section3End - section3Start);
    const transitionStart = section3End - transitionZoneHeight;
    
    if (scrollY < transitionStart) {
      // Still in section 3, before transition zone
      scrollProgress = 2/3;
    } else {
      // In transition zone - section 3 -> 4 (2/3 to 1)
      const progressInTransition = (scrollY - transitionStart) / transitionZoneHeight;
      scrollProgress = (2/3) + (progressInTransition * (1/3));
    }
  } else if (scrollY <= section4End) {
    // In section 4 - maintain progress at 1.0
    scrollProgress = 1.0;
  } else if (scrollY <= section5End) {
    // In section 5 - maintain progress at 1.0
    scrollProgress = 1.0;
  } else {
    // In section 6 - maintain progress at 1.0
    scrollProgress = 1.0;
  }
  
  scrollProgress = Math.min(scrollProgress, 1.0);
  
  // Update reeded glass smoothly based on scroll position
  currentScrollProgress = scrollProgress;
  
  // Early scroll takeover for camera zoom during startup
  // If user scrolls before startup sequence finishes, we smoothly blend to scroll-based zoom mapping.
  if (!startupCameraZoomKilled && scrollY > 4) { // very small threshold to catch quick scrolls
    gsap.killTweensOf(camera, 'zoom');
    startupCameraZoomKilled = true;
  }

  const computeScrollTargetZoom = () => {
    let target = 1.0;
    if (scrollY <= section1End) {
      const section1Progress = scrollY / section1End; // 0-1
      target = 1.0 - (section1Progress * 0.05); // 1.0 -> 0.95
    } else if (scrollY <= section2End) {
      const section2Progress = (scrollY - section1End) / (section2End - section1End); // 0-1
      target = 0.95 + (section2Progress * 0.05); // 0.95 -> 1.0
    } else {
      target = 1.0;
    }
    return target;
  };

  // Apply zoom mapping:
  // 1. During full startup (no early scroll) we let the startup timeline drive zoom.
  // 2. After startup finishes OR early scroll takeover triggered, we smoothly lerp toward the scroll target.
  // (While the face rig is on the zoom is its own.)
  if ((!startupActive || startupCameraZoomKilled) && !faceRig.on) {
    // If at the very top, snap to 1.0 to avoid lingering interpolation
    if (scrollY <= 1) {
      if (camera.zoom !== 1.0) {
        camera.zoom = 1.0;
        camera.updateProjectionMatrix();
      }
    } else {
      const desiredZoom = computeScrollTargetZoom();
      // Smoothly interpolate to avoid snap; faster when difference large.
      const diff = desiredZoom - camera.zoom;
      const lerpFactor = Math.abs(diff) > 0.04 ? 0.22 : 0.12; // larger step for bigger gaps
      camera.zoom = camera.zoom + diff * lerpFactor;
      // Clamp defensively
      if (camera.zoom < 0.5) camera.zoom = 0.5;
      if (camera.zoom > 2.0) camera.zoom = 2.0;
      camera.updateProjectionMatrix();
    }
  }
  
  // Get glass mode configuration for current progress
  const glassModeConfig = getGlassModeForProgress(scrollProgress);
  
  // After Work: the glass still covers the face as Work's veil lifts, then goes behind it (and its reeds widen),
  // then gives way to the landing screen's glass (afterWorkTimeline).
  const vh = window.innerHeight;
  const T = afterWorkTimeline(L, vh);
  const paneBehind = _smooth(T.leave, T.behind, scrollY);
  const glassRemovalProgress = _smooth(T.landingFrom, T.landingTo, scrollY);
  _faceClear = paneBehind;
  
  // Update reeded glass effects
  if (_reedEffect) {
    // Use scroll-based glass removal progress instead of binary trigger
    // Interpolate from current glass effect to 0 (section 1 level) based on scroll
    const effectiveProgress = glassModeConfig.effectProgress * (1 - glassRemovalProgress);
    setReededScrollProgress(_reedEffect, effectiveProgress);
    
    // Split-screen mode ends with the glass
    const effectiveSplitScreen = glassRemovalProgress < 1 ? glassModeConfig.splitScreen : false;
    // The right half's own progress stays put: it scales effectiveProgress, so fading it as well took the glass
    // off the right half sooner than the left, which showed as a grey veil over that half.
    const effectiveRightProgress = glassModeConfig.rightSideProgress;
    
    setReededScrollRefractionMultiplier(_reedEffect, scrollRefractionMultiplier);
    setReededSplitScreenMode(_reedEffect, effectiveSplitScreen, glassModeConfig.boundary, effectiveRightProgress);
    setGlassFrost(_reedEffect, frostForScroll(scrollProgress));
    setGlassFluteScale(_reedEffect, fluteScaleForScroll(scrollY, L, vh, T));
    setGlassPaneBehind(_reedEffect, paneBehind);
    // (Not at all while the iridescent light has the whole screen: section 2 has no glass.)
    setGlassZone(_reedEffect, !_iridZone.none);
    if (_reedPass) _reedPass.enabled = !!reededParams.enabled && !_iridZone.full;
  }
  
  // Update gradient background colors
  updateGradientColorsForScroll(scrollProgress);
  updateSection2Wash();
  
  // Update saturation based on scroll position
  updateSaturationForScroll(scrollProgress);
  
  // Section 6: Move camera left and rotate model to face left
  updateSection6Effects(scrollY, L, vh);
  updateCover(scrollY, L, vh);
  
  // Update current section for reference
  if (scrollY < section1End) {
    currentSection = 0;
  } else if (scrollY < section2End) {
    currentSection = 1;
  } else if (scrollY < section3End) {
    currentSection = 2;
  } else if (scrollY < section4End) {
    currentSection = 3;
  } else if (scrollY < section5End) {
    currentSection = 4;
  } else {
    currentSection = 5;
  }
  
  // Update music volume based on scroll section
  updateMusicVolumeForSection(currentSection);
  
  // Update performance HUD opacity based on section and animation state (skip during startup)
  const hudElement = handleScroll._hud && handleScroll._hud.isConnected
    ? handleScroll._hud : (handleScroll._hud = document.querySelector('.performance-hud'));
  if (hudElement && !startupActive) {
    // Base opacity from section context
    let targetOpacity = 1.0;
    if (scrollProgress > 0 && scrollProgress <= 1/3) {
      // During transition from section 1 to 2
      const t = scrollProgress / (1/3);
      targetOpacity = 1.0 - t * 0.5;
    } else if (currentSection > 0) {
      targetOpacity = 0.5;
    }

    // If animation is paused, fade HUD out completely
    if (typeof isAnimationPaused !== 'undefined' && isAnimationPaused) {
      targetOpacity = 0.0;
    }

    // CSS already has a smooth opacity transition. Written only when it changes: a style write every frame
    // would make the next layout read redo the page's style.
    if (handleScroll._hudOpacity !== targetOpacity) {
      handleScroll._hudOpacity = targetOpacity;
      hudElement.style.opacity = targetOpacity;
    }
  }
}

// Section 6 (LET'S TALK): the scene slides right and the head turns a little, as if the camera orbits.
// It follows the scroll: from just before LET'S TALK comes into view (its top S6_FROM_VH screens down the screen)
// to contact's top reaching the top of the screen, where the nav's jump to contact lands, eased at both ends.
// A light smoothing, by time, rounds off wheel steps and jumps.
const S6_FROM_VH = 1.05;
const S6_SMOOTH = 0.09;    // s, time constant of the smoothing
let s6Value = 0;           // eased and smoothed: what's applied
let s6LastMs = 0;

function updateSection6Effects(scrollY, L, vh) {
  // Right by 10 units on 16:10 and wider, into the middle of the space beside the form; on narrower screens
  // (4:3 tablets) the same share of the frame's width, or the head ran off the right edge.
  const maxSceneDelta = Math.min(10.0, 0.195 * (camera.right - camera.left));
  const maxModelRotY  = -0.315;    // ~-18° at 100% (negative = rotate to the right)

  const now = performance.now();
  const dt = s6LastMs ? Math.min(0.05, (now - s6LastMs) / 1000) : 1 / 60;
  s6LastMs = now;

  // Where contact is one column (phones, portrait tablets, ≤1024px), the head stays where it is: the copy lies
  // over it and the scene steps back (index.js).
  const singleColumn = ONE_COLUMN.matches;
  const contactTop = L.top[L.n - 1];
  const from = (Number.isFinite(L.talkTop) ? L.talkTop : contactTop) - S6_FROM_VH * vh;
  const target = singleColumn ? 0 : _smooth(from, Math.max(from + 0.5 * vh, contactTop), scrollY);
  s6Value += (target - s6Value) * (1 - Math.exp(-dt / S6_SMOOTH));

  scene.position.x = SCENE_BASE_X + maxSceneDelta * s6Value;
  if (GLTFHead) GLTFHead.rotation.y = maxModelRotY * s6Value + _bodyYaw;
}

// Section 2 on phones and portrait tablets (layout.js COVER) is set like a magazine's cover: the words across the top, the
// head in front of their feet. On a tall screen it stands there already. On a short one its hair would hide more than
// their feet, so it sinks a little as they arrive, as far as there is room above the nav, and rises as they leave.
const COVER_CROWN = 30.3, COVER_CHIN = 10.4; // the hair's top and the chin in the scene (world y)
const COVER_OVER = 0.42;  // how much of the letters' height the hair may cover
const COVER_CLEAR = 100;  // px left clear between the chin and the bottom of the screen: the nav
const COVER_ZOOM = 0.95;  // the camera's zoom there (computeScrollTargetZoom)
let coverValue = 0;       // how far it has sunk (world units), smoothed as s6Value is
let coverLastMs = 0;

function updateCover(scrollY, L, vh) {
  let target = 0;
  if (COVER.matches && L.wordsHeight > 0) {
    const top = L.top[1];
    const here = _smooth(top - 0.75 * vh, top - 0.1 * vh, scrollY) * (1 - _smooth(top + 0.1 * vh, top + 0.7 * vh, scrollY));
    if (here > 0) {
      const H = _lastCSSH || vh, perPx = (camera.top - camera.bottom) / COVER_ZOOM / H;
      const onScreen = (y) => H / 2 - (y - (camera.top + camera.bottom) / 2) / perPx; // px from the top
      const wanted = L.wordsFeet - COVER_OVER * L.wordsHeight - onScreen(COVER_CROWN);
      const room = vh - COVER_CLEAR - onScreen(COVER_CHIN);
      target = here * Math.max(0, Math.min(wanted, room)) * perPx;
    }
  }
  const now = performance.now();
  const dt = coverLastMs ? Math.min(0.05, (now - coverLastMs) / 1000) : 1 / 60;
  coverLastMs = now;
  if (target === coverValue) return;
  coverValue += (target - coverValue) * (1 - Math.exp(-dt / S6_SMOOTH));
  if (Math.abs(target - coverValue) < 1e-3) coverValue = target;
  scene.position.y = -coverValue;
  if (_bgGrad) _bgGrad.position.y = (camera.top + camera.bottom) / 2 - scene.position.y; // the room stays
}

// Use default scroll behavior - no snapping
// Monitor custom smooth scroll position
function monitorScrollEffects() {
  handleScroll();
  requestAnimationFrame(monitorScrollEffects);
}
monitorScrollEffects();

// Configuration functions for scroll effects
window.setScrollRefractionMultiplier = function(multiplier) {
  scrollRefractionMultiplier = Math.max(1, multiplier || 3.0);
  if (_reedEffect) {
    setReededScrollRefractionMultiplier(_reedEffect, scrollRefractionMultiplier);
  }
  console.log(`Scroll refraction multiplier set to: ${scrollRefractionMultiplier}x`);
};

window.setHeadMovementRestriction = function(restriction) {
  headMovementRestriction = Math.max(0, Math.min(1, restriction || 0.1));
  console.log(`Head movement restriction set to: ${headMovementRestriction * 100}%`);
};

handleResize();

// add all render passes -------------------------------------------------

composer.addPass(renderScene);
composer.addPass(new EffectPass(camera, bloomEffect, hueSatEffect, brightnessContrastEffect, smaaEffect));

// The bottom blur's effect: it also steps the scene back behind copy (sceneCalm.js).
let _bottomBlurEffect = null;
let _bottomBlurPass = null;
let _bottomBandPass = null; // the same blur over its band only, when the scene isn't calmed (OverlayEffects.js)

// Fluted glass, between grading and grain so grain overlays it. Before it: blurred copies of the picture (for
// the glass's frost and the bottom blur), and the bottom blur itself, so the scene's lower edge softens under
// the glass rather than the glass softening with it.
{
  const created = createReededPass(camera);
  _reedEffect = created.effect;
  _reedPass = created.pass;
  setReededResolution(_reedEffect, window.innerWidth, window.innerHeight);
  _reedPass.enabled = !!reededParams.enabled;
  const pyramid = createBlurPyramidPass(_reedEffect);
  composer.addPass(pyramid);
  const bottomBlur = createBottomBlurPass(camera, pyramid);
  _bottomBlurEffect = bottomBlur.effect;
  _bottomBlurPass = bottomBlur.pass;
  composer.addPass(bottomBlur.pass);
  _bottomBandPass = new BottomBandPass(pyramid);
  _bottomBandPass.enabled = false;
  composer.addPass(_bottomBandPass);
  composer.addPass(_reedPass);
}

// EYE CANDY, BEYOND PRETTY and the tagline: drawn in the scene's picture, behind the head and all its hair
// (sceneText.js).
const sceneText = createSceneText({
  camera, renderer,
  getDepthTarget: () => animate._depthRT || null,
});
composer.addPass(sceneText.pass);
sceneText.setEnabled(true);

// Embers rising through the middle of the scene, on the hair's wind (embers.js): a back layer in the scene, under
// the glass and behind the head, and a few nearer ones in this pass after it (hidden where the head is). None with reduced motion.
const embers = createEmbers({
  scene, camera, renderer, touch: IS_TOUCH_DEVICE,
  getDepthTarget: () => animate._depthRT || null,
});
composer.addPass(embers.pass);
// How many show, per section (DOM order: intro, eye candy, about, Work, the empty stretch after it, contact).
// Fullest on the intro; fewer beside section 2's words and About's copy; none under Work's veil; back nearly in full
// once it lifts, through contact. Each change runs over most of a screen about where the section
// reaches the middle of the screen. At contact they follow the head to the right (updateSection6Effects).
const EMBERS_BY_SECTION = [1, 0.7, 0.35, 0, 1, 0.9];
let _embersIntro = 0; // eases in once the intro is over
function updateEmbers(delta, calm) {
  if (PREFERS_REDUCED_MOTION) { embers.update({ dt: delta, amount: 0 }); return; }
  const L = pageLayout();
  const vh = window.innerHeight || 1;
  const y = getCurrentScrollPosition() || 0;
  let amount = EMBERS_BY_SECTION[0];
  for (let i = 1; i < Math.min(L.n, EMBERS_BY_SECTION.length); i++) {
    const at = L.top[i] - vh / 2;
    amount += (EMBERS_BY_SECTION[i] - EMBERS_BY_SECTION[i - 1]) * _smooth(at - 0.4 * vh, at + 0.4 * vh, y);
  }
  _embersIntro = startupActive ? 0 : Math.min(1, _embersIntro + delta / 2.5);
  // They step back with the scene behind copy (calm; much less after Work, or phones' contact would have none).
  const afterWork = L.n > 4 ? _smooth(L.top[4] - 0.9 * vh, L.top[4] - 0.1 * vh, y) : 0;
  amount *= _embersIntro * _embersIntro * (1 - (0.85 - 0.55 * afterWork) * calm);
  if (window.__projectOverlayOpen) amount = 0;
  const perScreen = ((camera.top - camera.bottom) / camera.zoom) * (vh / Math.max(1, _lastCSSH || vh));
  embers.update({
    dt: delta,
    windSpeed: mixer ? mixer.timeScale / WIND_BASE_TS : 1,
    amount,
    dim: _themeMix(1, 0), // none in light mode (the iridescent light turns them to glitter as it reaches them: embers.js)
    scroll: (y / vh) * perScreen,
    shiftX: scene.position.x - SCENE_BASE_X,
    quality: _effectQualityLevel,
  });
}
// The scene's modes (sceneTheme.js): dark (the site's own), light (the switch, and Contact's end) and the iridescent
// light, which section 2 brings with the scroll and takes away again (or the switch, everywhere).
// Light mode: the head turns into its light theme as Blender baked it (headLook, headThemeMeshes), the room turns pale
// (the background's uLight), the grade that warms and darkens the dark scene steps aside, the eyes and collar take the
// theme's colours, and the type in the scene turns to ink. The room, the head and the page change together.
// The iridescent light (iridescence.js): the same head as dark chrome and glass in a deep blue room. Everything that
// belongs to the whole picture (the grade, the grain, the eyes, the bloom) stays as dark mode has it, so nothing ahead
// of the light's edge changes.
function loadThemeMaps(theme, maps) {
  const loader = new THREE.TextureLoader();
  return Promise.all(Object.entries(theme.maps).map(([key, url]) => new Promise((resolve, reject) => loader.load(url, (tex) => {
    tex.flipY = false; // glTF's UVs
    tex.anisotropy = MAX_ANISOTROPY;
    maps[key].value = tex;
    try { renderer.initTexture(tex); } catch {} // uploaded now, not on the first frame of the change
    resolve();
  }, undefined, reject))));
}
// Draws the head once in the given end-state materials, out of sight and tiny: some drivers finish a shader only as it is
// first drawn with, and then the swap at the end of a change stalled (0.2 s as Contact's light covered the screen).
function prewarmHead(which, irid) {
  const target = renderer.getRenderTarget(), on = iridUniforms.uIridOn.value;
  const rt = new THREE.WebGLRenderTarget(4, 4);
  try {
    for (const h of headThemeMeshes) if (h[which]) h.mesh.material = h[which];
    iridUniforms.uIridOn.value = irid;
    renderer.compile(scene, camera);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
  } catch {} finally {
    renderer.setRenderTarget(target);
    iridUniforms.uIridOn.value = on;
    for (const h of headThemeMeshes) h.mesh.material = h.lit;
    rt.dispose();
  }
}
const LIGHT_THEME = headThemes.light;
function loadLightMaps() {
  if (LIGHT_THEME.eye) THEME.eyeLight.set(LIGHT_THEME.eye);
  if (LIGHT_THEME.black) THEME.blackLight.set(LIGHT_THEME.black);
  return loadThemeMaps(LIGHT_THEME, headLook.maps).then(() => {
    prepareBaked();
    for (const h of headThemeMeshes) {
      if (!h.baked || !headLook.maps[h.key].value) continue;
      // The GLB's UVs are quantized (gltfpack): its own textures carry the transform that undoes it, which a bake
      // shown on its own needs too. (Blended in, the lit material's UVs already have it.)
      const tex = headLook.maps[h.key].value.clone();
      const own = h.lit.map;
      if (own) {
        tex.offset.copy(own.offset); tex.repeat.copy(own.repeat);
        tex.rotation = own.rotation; tex.center.copy(own.center);
      }
      tex.needsUpdate = true;
      h.baked.map = tex;
      try { renderer.initTexture(tex); } catch {}
    }
  });
}
// The finished change draws the head unlit: the bake as it is (the texel, untouched, as in patchHeadMaterial). Made, and
// drawn once, under the loading screen, with a stand-in for the bakes, which come when they are needed.
function prepareBaked() {
  for (const h of headThemeMeshes) {
    if (h.baked || !headLook.maps[h.key]) continue;
    const stand = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
    stand.needsUpdate = true;
    h.baked = new THREE.MeshBasicMaterial({ map: stand, toneMapped: false, fog: h.lit.fog, side: h.lit.side });
  }
}
// What the iridescent light needs, worked out from the model under the loading screen: the hair's glass (how clear each
// part is, and its triangles back to front, iridescence.js), and the materials the head draws with once the light has
// covered everything. Nothing is downloaded: they use dark mode's own maps.
let _hairTheme = null;
// The hair is glass in it: drawn after everything solid, over what is behind it, and in one go. three r130 draws a
// transparent two-sided mesh twice a frame, its far faces and then its near ones, as two other kinds of material: their
// shaders were made on the spot (0.6 s of the first scroll into section 2), and the hair's 25,000 triangles went
// through twice in every frame after. They are in order as they are (prepareHairGlass).
function drawOnce(mesh) {
  let held = null;
  mesh.onBeforeRender = (_r, _s, _c, _g, material) => { if (material.transparent) { held = material; held.transparent = false; } };
  mesh.onAfterRender = () => { if (held) { held.transparent = true; held = null; } };
}
function setHairGlass(on) {
  const m = _hairTheme.lit;
  if (m.transparent !== on) { m.transparent = on; m.blending = on ? THREE.CustomBlending : THREE.NormalBlending; }
  setHairSorted(_hairTheme.mesh, on);
}
let _iridPrepared = null;
function prepareIridescence() {
  if (_iridPrepared) return _iridPrepared;
  const of = (key) => headThemeMeshes.find((h) => h.key === key);
  const hair = of('Hair'), face = of('Face');
  if (!hair || !face) return Promise.resolve(false);
  _hairTheme = hair;
  for (const h of headThemeMeshes) {
    if (h.irid || h.key === 'Eyes' || !h.lit.map) continue;
    const b = IS_TOUCH_DEVICE ? null : BRUSH[h.key];
    const rows = b ? b.rows / 256 * BRUSH_UV_UNITS : 0;
    h.irid = createIridMaterial({
      mesh: h.mesh, key: h.key, lit: h.lit, shadow: h.shadow,
      brush: b ? { texture: brushTexture(), scale: new THREE.Vector2(rows / b.stretch, rows), depth: b.depth, colour: b.colour } : null,
    });
  }
  // Blended premultiplied: where the hair is still dark mode's, solid, it covers what is behind it all the same.
  hair.lit.blendSrc = THREE.OneFactor; hair.lit.blendDst = THREE.OneMinusSrcAlphaFactor;
  hair.mesh.renderOrder = 1; // after the sparks behind the head (embers.js), which show through it
  drawOnce(hair.mesh);
  return (_iridPrepared = prepareHairGlass(hair.mesh, face.mesh).then(() => { sceneTheme.ready(); return true; }));
}
/** Every shader the scene draws with, asked for at once (shaderWarmup.js). Only in the live build: in development each
 *  is checked for errors as it is made, so asking early would only hold the logo's drawing up. */
function compileShadersAhead() {
  if (process.env.NODE_ENV !== 'production') return () => {};
  prepareIridescence();
  prepareBaked();
  const wear = (which) => { for (const h of headThemeMeshes) h.mesh.material = (which && h[which]) || h.lit; };
  return compileAhead(renderer, scene, camera, composer, [() => wear('irid'), () => wear('baked'), () => wear()]);
}
/** Both looks' own materials, compiled and drawn once under the loading screen. */
function prewarmLooks() {
  prepareIridescence();
  prepareBaked();
  prewarmHead('irid', 2);
  prewarmHead('baked', 0);
}
const sceneTheme = createSceneTheme({
  prepare: { light: loadLightMaps },
  reducedMotion: PREFERS_REDUCED_MOTION,
});
// Console: window.__sceneTheme.status (the mode shown and the shares of each look as drawn).
window.__sceneTheme = {
  get status() {
    const r = (x) => +x.toFixed(2);
    return {
      mode: sceneTheme.mode, light: _themeHead, shares: { ..._themeShares }, zone: { ..._iridZone }, on: iridUniforms.uIridOn.value,
      brief: `${sceneTheme.mode} on${iridUniforms.uIridOn.value} ${r(_iridZone.bottom)}..${r(_iridZone.top)} i${r(_themeShares.i)}`,
    };
  },
};
const THEME = {
  eyeDark: new THREE.Color(0x0053ED), eyeLight: new THREE.Color(0xF6EEE2),
  blackDark: new THREE.Color(0x000000), blackLight: new THREE.Color(0x6E7180),
  coverDark: new THREE.Color(0x000000), coverLight: new THREE.Color(0xE7DED3),
  eyeGlow: 0.3, // the eyes' glow in light mode, as a share of the dark one's
};
// Light mode's floor: the room's pale colour rising over the bottom of the bust, as the bake fades out there (the
// dark scene does the same into black, the sweater's own colour).
let _lightFog = null;
function placeLightFog() {
  if (!_lightFog) {
    _lightFog = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xE7DED3) }, uOpacity: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
        void main() { float a = pow(1.0 - vUv.y, 1.7); gl_FragColor = vec4(uColor, a * uOpacity); }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    _lightFog.name = 'LightModeFloor';
    _lightFog.renderOrder = 998; // over the bust, under the phones' bottom cover
    _lightFog.frustumCulled = false;
    scene.add(_lightFog);
  }
  const fw = camera.right - camera.left, fh = camera.top - camera.bottom;
  const h = fh * 0.34;
  _lightFog.scale.set(fw * 3, h, 1); // wide enough to cover the scene's shift at contact on any screen
  _lightFog.position.set((camera.left + camera.right) * 0.5 - (scene.position?.x || 0), camera.bottom + h * 0.5 - (scene.position?.y || 0), 99);
}

let _iridLastScroll = 0;
let _themeKey = '0|0|0'; // (the intro sets the same things itself: nothing is touched until a look changes)
/** th: the modes' state this frame (sceneTheme.step); zone: the scroll's light (updateIridZone). */
function applySceneTheme(th, zone) {
  const light = th.light;
  // How much of the picture the iridescent light has: none, part of it (an edge on screen) or all.
  const shareOf = (pick) => pick[0] + pick[1] * zone.share;
  const fullOf = (pick) => pick[0] >= 1 || (pick[1] > 0 && zone.full), noneOf = (pick) => pick[0] <= 0 && (pick[1] <= 0 || zone.none);
  const settled = th.turn >= 1;
  let on = fullOf(th.to) && (settled || fullOf(th.from)) ? 2 : noneOf(th.to) && (settled || noneOf(th.from)) ? 0 : 1;
  // Contact's other mode (dawn.js): how much of the picture it has, and how light the picture is at a height of it.
  const dawn = th.dawn, k = (window.innerHeight || 1) / Math.max(1, _lastCSSH || window.innerHeight || 1); // (the canvas can be taller than the screen)
  const dawnShare = dawn.on ? (dawnCover(dawn.front, 0.15) + dawnCover(dawn.front, 0.5) + dawnCover(dawn.front, 0.85)) / 3 : 0;
  const lightAt = (h) => (dawn.on ? light + (dawn.over - light) * dawnCover(dawn.front, h) : light);
  const irid = (settled ? shareOf(th.to) : shareOf(th.from) + (shareOf(th.to) - shareOf(th.from)) * _smooth(0.15, 0.75, th.turn)) * (1 - dawnShare);
  if (dawn.on) on = dawn.on === 2 ? 0 : Math.min(on, 1);
  const U = iridUniforms;
  U.uIridOn.value = on;
  U.uDawn.value.set(1 - (1 - dawn.front) * k, DAWN.soft * k, dawn.over, dawn.on);
  U.uIridZone.value.set(zone.top, zone.bottom, zone.soft, 0);
  U.uIridPick.value.set(th.from[0], th.from[1], th.to[0], th.to[1]);
  U.uIridTurn.value = th.turn;
  // The studio's lights go with the scroll; where the switch has the light everywhere it rests as on screen 2.
  // (All of it: before Contact's other mode, which takes it away as it comes up.)
  const all = settled ? th.to[0] : th.from[0] + (th.to[0] - th.from[0]) * th.turn;
  U.uIridShift.value = zone.shift * (1 - all);

  if (_bgGrad) _bgGrad.material.uniforms.uLightTo.value = th.spread;
  const wl = (light + (dawn.over - light) * dawnShare) * (1 - irid);
  if (wl > 0) placeLightFog(); // follows the frame (the scene moves in the last sections)

  // The head: once a look has all of it, that look's own materials; on the way, the lit one, which works both out.
  // The hair turns to glass with the light.
  const allLight = dawn.on === 2 ? dawn.over === 1 : !dawn.on && light >= 1;
  for (const h of headThemeMeshes) {
    const want = on === 2 && h.irid ? h.irid : allLight && on === 0 && h.baked ? h.baked : h.lit;
    if (h.mesh.material !== want) h.mesh.material = want;
  }
  if (_hairTheme) setHairGlass(on > 0);
  // (Its eyes are the dome's alone: the dark looks' glowing discs stand in front of it, and would cover the lids.)
  for (const e of eyeMeshes) if (e.material.name !== 'Eye outer') e.visible = on < 2;

  // What the visitor holds off (sceneTheme.js): then section 2 has dark mode's wine wash, and its words the page's reds
  // (ink, in a held light room), not silver.
  if (_bgGrad) _bgGrad.material.uniforms.uWashOn.value = th.held;
  sceneText.setLook({ ink: wl * th.held, silver: 1 - th.held });

  const key = `${light}|${irid}|${all}|${dawn.on ? dawn.front : 0}|${dawn.over}`;
  if (key === _themeKey) return;
  _themeKey = key;
  _themeShares = { d: 1 - irid - wl, l: wl, i: irid };
  _themeRoom = { top: lightAt(1) * (1 - irid), bottom: lightAt(0) * (1 - irid) }; _themeHead = light;
  if (_lightFog) { _lightFog.material.uniforms.uOpacity.value = 0.9 * lightAt(0.1) * (1 - irid); _lightFog.visible = wl > 0; }
  if (_reedEffect) {
    // The glass's own shading reads as stripes on a pale room: much less of it.
    const R = _reedEffect.uniforms;
    R.get('matteStrength').value = reededParams.matteStrength * _themeMix(1, 0.2);
    R.get('spec').value = reededParams.spec * _themeMix(1, 0.5);
    R.get('disp').value = reededParams.disp * (1 + (IRID_SCENE.glassDisp - 1) * all * (1 - dawnShare));
  }
  updateGrain(grainEffect, { opacity: (IS_TOUCH_DEVICE && isPhoneWidth() ? 0.03 : 0.06) * _themeMix(1, 0.55) });
  if (_bgGrad) {
    const B = _bgGrad.material.uniforms;
    B.uLight.value = light;
  }
  if (_bottomCover) _bottomCover.material.uniforms.uColor.value.copy(THEME.coverDark).lerp(THEME.coverLight, lightAt(0.05) * (1 - irid));
  hueSatEffect.hue = 0.09 * _themeMix(1, 0);
  updateSaturationForScroll(0);
  brightnessContrastEffect.brightness = _themeMix(-0.07, 0);
  brightnessContrastEffect.contrast = _themeMix(0.07, 0);
  bloomEffect.intensity = _themeMix(BLOOM, BLOOM, iridBloom());
  headLook.uTheme.value = light;
  blackMaterial.color.copy(THEME.blackDark).lerp(THEME.blackLight, lightAt(0.2) * (1 - irid));
  for (const m of eyeMeshes) {
    if (m.material && m.material.emissive) m.material.emissive.copy(THEME.eyeDark).lerp(THEME.eyeLight, lightAt(0.6) * (1 - irid));
  }
}

// Eye lasers, drawn after the glass and before the grain (eyeLasers.js). Allowed on screens 1–2, dimming away
// over the 10vh before screen 3 is halfway up the screen.
function laserWeight() {
  if (startupActive || IS_TOUCH_DEVICE || window.__projectOverlayOpen || faceRig.on) return 0;
  const L = pageLayout();
  if (L.n < 3) return 0;
  const vh = window.innerHeight;
  return _clamp01((L.top[2] - 0.5 * vh - getCurrentScrollPosition()) / (0.1 * vh));
}
const eyeLasers = createEyeLasers({
  renderer,
  getCamera: () => camera,
  getEyes: () => eyeMeshes.filter((e) => e.material.name !== 'Eye outer'), // the glowing discs, which turn with the gaze
  getWeight: laserWeight,
  getCssSize: () => ({ x: window.innerWidth, y: window.innerHeight }),
});
composer.addPass(eyeLasers.pass);

composer.addPass(new EffectPass(camera, grainEffect));

// Create gradient background so it also refracts through the glass
createGradientBackground();
positionGradientBackgroundFromFrustum();

// Dark startup: hide red glow gradients until lights turn on
try {
  if (_bgGrad && _bgGrad.material && _bgGrad.material.uniforms) {
    const u = _bgGrad.material.uniforms;
    // Capture defaults from shader uniforms (in case they change in code)
    if (typeof u.uGlowIntensity?.value === 'number') {
      _bgGlow1Default = u.uGlowIntensity.value;
      _bgGlow1BaseIntensity = u.uGlowIntensity.value; // Set base intensity for music reactivity
    }
    if (typeof u.uGlow2Intensity?.value === 'number') {
      _bgGlow2Default = u.uGlow2Intensity.value;
      _bgGlow2BaseIntensity = u.uGlow2Intensity.value; // Set base intensity for music reactivity
    }
    if (u.uGlowIntensity) u.uGlowIntensity.value = 0.0;
    if (u.uGlow2Intensity) u.uGlow2Intensity.value = 0.0;
  }
} catch (e) { /* no-op */ }

// Apply initial DPR & quality (ensures correct sizing before first frame bursts heavy effects)
_applyRendererPixelRatio();
applyEffectQuality();

// Animation pause state for performance optimization
let isAnimationPaused = false;
let animationPauseTimeout = null;
let animationResumeTimeout = null;

function pauseAnimation() {
  if (!isAnimationPaused) {
    isAnimationPaused = true;
    // Trigger resume guard to prevent performance system from degrading quality
    // during the pause (prevents misinterpreting pause as performance drop)
    if (typeof _triggerResumeGuard === 'function') {
      _triggerResumeGuard();
    }
  }
}

function resumeAnimation() {
  if (isAnimationPaused) {
    isAnimationPaused = false;
    // Trigger resume guard to allow scene to stabilize after resuming
    // without the performance system making unnecessary changes
    if (typeof _triggerResumeGuard === 'function') {
      _triggerResumeGuard();
    }
    // Reset clock so the first resumed frame doesn't get a huge delta
    try { clock.getDelta(); } catch {}
    // Restart the animation loop
    requestAnimationFrame(animate);
  }
}

// Auto-pause rendering when the canvas is fully obscured (saves GPU), resume instantly when visible.
let _autoPausedByOcclusion = false;

let _darkOverlayEl = null;
function _isSceneFullyObscured() {
  // A project page covers the whole screen.
  if (window.__projectOverlayOpen) return true;

  // If blinds fully cover, scene is not visible.
  const blindsOverlay = document.getElementById('blinds-overlay');
  if (blindsOverlay?.dataset?.blindsCovered === '1') return true;

  // If dark overlay is fully opaque, scene is not visible.
  // (index.js sets its opacity inline; reading that, not the computed style, avoids a style recalculation every
  // frame, since this runs on every animation frame.)
  const darkOverlay = _darkOverlayEl || (_darkOverlayEl = document.getElementById('dark-overlay'));
  if (darkOverlay) {
    const opacity = parseFloat(darkOverlay.style.opacity || '0');
    if (opacity >= 0.995) return true;
  }

  return false;
}

// Phones: while a project covers the home page, shrink the scene's GPU buffers (drawing buffer, postprocessing
// targets, depth target) to 1px so the project (the Nexus article runs in a frame on top) has the memory. iOS
// reloads a page that runs out of it. Scene state is untouched; sizes come back before the next render.
let _sceneBuffersReleased = false;
function _releaseSceneBuffers() {
  if (_sceneBuffersReleased) return;
  _sceneBuffersReleased = true;
  renderer.setSize(1, 1, false); // false: the canvas keeps its CSS size
  composer.setSize(1, 1, false);
  if (animate._depthRT) animate._depthRT.setSize(1, 1);
}
function _restoreSceneBuffers() {
  if (!_sceneBuffersReleased) return;
  _sceneBuffersReleased = false;
  _applyRendererPixelRatio(); // back to _lastCSSW x _lastCSSH; animate() resizes the depth target to match
}

function _syncRenderPauseWithOcclusion() {
  // Don't pause during startup so initial experience stays consistent.
  if (typeof startupActive !== 'undefined' && startupActive) return;

  const obscured = _isSceneFullyObscured();

  if (IS_TOUCH_DEVICE) {
    if (window.__projectOverlayOpen && isAnimationPaused) _releaseSceneBuffers();
    else if (!window.__projectOverlayOpen) _restoreSceneBuffers();
  }

  if (obscured && !isAnimationPaused) {
    _autoPausedByOcclusion = true;
    pauseAnimation();
  } else if (!obscured && isAnimationPaused && _autoPausedByOcclusion) {
    _autoPausedByOcclusion = false;
    resumeAnimation();
  }
}

// Keep checking occlusion even when the main render loop is paused.
function _monitorRenderOcclusion() {
  _syncRenderPauseWithOcclusion();

  // Keep non-render smoothing responsive while paused.
  if (isAnimationPaused) {
    applyMusicVolumeSmoothing();
    applyVisualizerRangeSmoothing();
    applySpotlightIntensitySmoothing();
  }

  requestAnimationFrame(_monitorRenderOcclusion);
}
_monitorRenderOcclusion();

const _rtSize = new THREE.Vector2();
function animate() {
    // Skip rendering if paused for performance
    if (isAnimationPaused) {
      return;
    }
  
    const delta = clock.getDelta();
  // While the loading screen covers the page, the scene isn't drawn: it can't be seen yet, and on phones its
  // frames took the main thread and the GPU from the logo's drawing, which stuttered.
  // (Nor while the page's painting is warmed up, after the first frame: a weak GPU has enough to do.)
  if (!startupTriggered || warming) {
    requestAnimationFrame(animate);
    return;
  }
  renderer.info.reset(); // a new frame for three.js (see autoReset above)
  // Adaptive performance update (hybrid DPR + effect tier)
  perfAdaptiveUpdate(delta);
    
    // Update wind animation with scroll-based speed reduction
    if (mixer) {
      // Gradually reduce wind speed from section 2 through section 3
      let windSpeedMultiplier = 1.0; // Default full speed

      if (currentScrollProgress > 1/3) { // Start slowing down at section 2
        // Map scroll progress from 1/3 to 2/3 (sections 2-3) to speed multiplier from 1.0 to 0.5
        const slowdownProgress = Math.min(1.0, (currentScrollProgress - 1/3) / (1/3)); // 0 to 1 over sections 2-3
        windSpeedMultiplier = 1.0 - (slowdownProgress * 0.5); // Gradually reduce from 1.0 to 0.5
      }

      const effectiveWindSpeed = WIND_BASE_TS * windSpeedMultiplier;

      mixer.timeScale = effectiveWindSpeed;
      mixer.update(delta);   // breathing and wind
    }
    
    // Eye lasers (experiment): returns how much the eyes should brighten while they fire.
    const laserBoost = eyeLasers.update(delta);

    // Expressions (no blinks while the lasers fire), and the nostrils with the breath once breathing has begun.
    if (faceRig.on) faceRig.update(delta); // (the face and the eyes are the rig's)
    else if (headExpressions) {
      headExpressions.breathe(_breathPhase, allowBreathing && !_reduceMotionMQ?.matches ? _chinGain : 0);
      driveExpressions(delta, laserBoost);
      headExpressions.update(delta, { eyesBusy: laserBoost > 0.02 });
    }
    // The gaze: toward the cursor and ahead of the head while it follows the cursor, looking about otherwise.
    if (eyeLook && !faceRig.on) eyeLook.update(delta, allowHeadLook && !IS_TOUCH_DEVICE ? _eyeCue : _EYES_IDLE, _themeShares.i);

    // Update eye intensity with scroll-based reduction
    if (eyeMeshes.length > 0) {
      // The eyes glow at 70% from About on, behind the copy, and come back to full as the glass leaves the face
      // after Work (_faceClear).
      const finalSectionProgress = Math.max(0, (currentScrollProgress - 0.5) * 2.0); // 0-1 in final section only
      const eyeIntensityMultiplier = 1.0 - (finalSectionProgress * 0.3 * (1 - _faceClear));
      // The glow swells a little with each breath (in with the inhale), once breathing has begun.
      const breathGlow = allowBreathing && !_reduceMotionMQ?.matches ? 1 + 0.05 * Math.sin(_breathPhase) * _chinGain : 1;
      _eyeGlow.value = breathGlow * (1 + 1.6 * laserBoost);
      const effectiveEyeIntensity = baseEyeIntensity * eyeIntensityMultiplier * _eyeGlow.value * _themeMix(1, THEME.eyeGlow);
      
      eyeMeshes.forEach(m => {
          if (m.material && m.material.emissiveIntensity !== undefined) {
            m.material.emissiveIntensity = effectiveEyeIntensity;
          }
        });
    }

  // Advance reeded time and render
  if (_reedEffect) tickReededTime(_reedEffect, delta);

  // Update music-reactive lighting (only if audio system initialized)
  if (typeof isAudioPlaying !== 'undefined' && isAudioPlaying && analyser && dataArray) {
    updateReactiveLighting();
  }

  // Apply smooth music volume transitions based on scroll section
  applyMusicVolumeSmoothing();

  // Apply smooth visualizer range transitions based on scroll section
  applyVisualizerRangeSmoothing();

  // Apply smooth spotlight intensity transitions based on scroll section
  applySpotlightIntensitySmoothing();

  // The scene's mode and its changes (sceneTheme.js), and section 2's iridescent light (the scroll's). Its lights drift
  // with time, and on as the page scrolls.
  {
    const zone = updateIridZone();
    const sy = getCurrentScrollPosition();
    const th = sceneTheme.step(delta, zone, dawnFront(sy, pageLayout().talkTop, window.innerHeight || 1));
    const moved = Math.min(0.25, Math.abs(sy - _iridLastScroll) / Math.max(1, window.innerHeight));
    _iridLastScroll = sy;
    iridUniforms.uIridTime.value += delta + IRID_SCENE.scrollFlow * moved;
    renderer.getDrawingBufferSize(iridUniforms.uIridRes.value);
    if (_reedEffect) {
      // The room's reeds are the glass's own (the same width, from the same middle), in screen heights.
      const R = _reedEffect.uniforms, res = R.get('resolution').value;
      iridUniforms.uIridReed.value = Math.max(4, R.get('fluteWidthPx').value * R.get('uFluteScale').value) / Math.max(1, res.y);
    }
    applySceneTheme(th, zone);
    if (iridUniforms.uIridOn.value > 0) {
      // The light the metal catches: toward the cursor (desktop, while it moves), else on a slow orbit, both above
      // the eyes: lower, it stood on the nose.
      const t = iridUniforms.uIridTime.value;
      let tx = Math.sin(t * 0.31) * 0.85, ty = 0.80 + Math.cos(t * 0.23) * 0.20;
      if (!IS_TOUCH_DEVICE && !_cursorAway && Date.now() - lastMouseMoveTime < 4000) {
        tx = (mousecoords.x / Math.max(1, window.innerWidth)) * 2 - 1;
        ty = 1 - (mousecoords.y / Math.max(1, window.innerHeight)) * 1.1;
      }
      const l = iridUniforms.uIridLight.value, k = 1 - Math.exp(-delta * IRID_SCENE.lightEase);
      l.set(l.x + (tx * 1.2 - l.x) * k, l.y + (ty - l.y) * k);
      iridUniforms.uIridHead.value.set(scene.position.x, 17 + scene.position.y, 11);
    }
  }

  // --- Depth pass for reeded effect ---
  // Create depth RT lazily (once)
  if (!animate._depthRT) {
    const size = renderer.getSize(_rtSize);
    animate._depthRT = new THREE.WebGLRenderTarget(size.x, size.y, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });
    animate._depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    animate._depthOverrideOld = null;
  }
  // Keep depth RT in sync with size
  {
    const size = renderer.getSize(_rtSize);
    if (animate._depthRT.width !== size.x || animate._depthRT.height !== size.y) {
      animate._depthRT.setSize(size.x, size.y);
    }
  }

  // Render scene to depth RT using override material
  const oldTarget = renderer.getRenderTarget();
  const oldAutoClear = renderer.autoClear;
  renderer.autoClear = true;
  animate._depthOverrideOld = scene.overrideMaterial;
  scene.overrideMaterial = animate._depthMat;
  // Light mode's floor is a veil of colour, not a surface: with the depth material it would stand in front of
  // everything over the bottom third, and the glass and the scene's type would stop at its top edge.
  const fogShown = !!(_lightFog && _lightFog.visible);
  if (fogShown) _lightFog.visible = false;
  // The embers too: sparks, not surfaces.
  const embersShown = embers.backMesh.visible;
  embers.backMesh.visible = false;
  renderer.setRenderTarget(animate._depthRT);
  renderer.clear();
  renderer.render(scene, camera);
  if (fogShown) _lightFog.visible = true;
  embers.backMesh.visible = embersShown;
  scene.overrideMaterial = animate._depthOverrideOld;
  renderer.setRenderTarget(oldTarget);
  renderer.autoClear = oldAutoClear;

  // Section 2's words: place and redraw them (they're drawn after the glass, against this depth).
  sceneText.update();
  // Section 2's words as the glass hair sees them (iridescent mode: sceneText.js draws them into a layer of their own).
  iridUniforms.uTextLayer.value = sceneText.layerTexture;
  iridUniforms.uTextOn.value = sceneText.layerOn ? 1 : 0;

  // Behind copy, the scene racks out of focus and its tones settle (index.js sets the target per section).
  const _calm = stepSceneCalm(delta);
  setSceneCalm(_calm, _bottomBlurEffect, _reedEffect);
  updateEmbers(delta, _calm);
  // Not calmed: the bottom blur over its band only; calmed (the whole picture out of focus), the full pass.
  {
    const band = _calm < 0.0005;
    // The full pass also runs for the first few frames (under the loading screen), so its shader is compiled
    // before the first calmed section rather than on arriving there.
    animate._frames = (animate._frames || 0) + 1;
    if (_bottomBlurPass) _bottomBlurPass.enabled = !band || animate._frames <= 3;
    if (_bottomBandPass) _bottomBandPass.enabled = band;
  }
  // Phones: a light settling of the tones. Phones and portrait tablets (layout.js WHOLE_GLASS): no split in the glass.
  // Desktop: the focus pull alone, with no darkening.
  const phoneLayout = window.innerWidth <= 768;
  // (No settling in light mode: on a pale room it greyed the picture.)
  setPhoneLook(_bottomBlurEffect, _reedEffect, { tone: phoneLayout ? 0.3 * _themeMix(1, 0, 0.5) : 0, whole: WHOLE_GLASS.matches ? 1 : 0 });

  // Feed depth texture to reeded shader
  if (_reedEffect) {
    setReededDepth(_reedEffect, animate._depthRT.texture, camera.near, camera.far);
  }

  // Post stack
  composer.render();
  screenEdges.capture(_themeRoom, { lit: iridUniforms.uIridOn.value > 0, scrolled: iridUniforms.uIridOn.value === 1 || iridUniforms.uDawn.value.w === 1 });

  // Glow blobs removed

    currentTime += 1/60;

    requestAnimationFrame(animate)
}

animate();

// The phones' film (src/headFilm.js, tools/phone/film.mjs): on a dev server, at ?film, the scene stops once the intro is
// over and is drawn a frame at a time, as asked for.
if (process.env.NODE_ENV !== 'production' && new URLSearchParams(window.location.search).has('film')) {
  // The brushed metal (brushedMetal.js) is as fine as a desktop's pixels; a phone's head is smaller, and there it blurred
  // into plain metal. Wider streaks for the film, their sides as steep. (The materials are made later, from these numbers.)
  const wider = 0.55;
  if (typeof BRUSH !== 'undefined') for (const b of Object.values(BRUSH)) if (b.rows && b.depth) { b.rows *= wider; b.depth /= wider; }
  window.addEventListener('portfolio:startup-done', async () => {
    const { createHeadFilm } = await import('./headFilm.js');
    await prepareIridescence();
    await loadLightMaps();
    window.__headExpr?.auto(false);
    setTimeout(() => {
      pauseAnimation();
      allowBreathing = allowHeadLook = false;
      placeLightFog();
      createHeadFilm({
        renderer, scene, camera, composer, model: GLTFHead, mixer, chin, expressions: headExpressions, eyeLook, iridUniforms,
        passes: [_reedPass, _bottomBlurPass, _bottomBandPass, sceneText.pass, embers.pass, eyeLasers.pass],
        hide: [_bottomCover, _lightFog, embers.backMesh],
        room: () => _bgGrad,
        setEyes: (k) => { for (const m of eyeMeshes) if (m.material?.emissiveIntensity !== undefined) m.material.emissiveIntensity = baseEyeIntensity * k; },
        // light: 0 dark, 1 light; irid: the iridescent light's radius (screen heights; 0 none, 9 all of it); dawn: Contact's edge.
        theme: ({ light = 0, irid = 0, sunY = 0.45, lag = 1, dawn = -10, shift = 0 }) => {
          _themeKey = '';
          applySceneTheme(
            { light, spread: 1, from: [0, 1], to: [0, 1], turn: 1, held: 0, dawn: { over: 1, front: dawn, on: dawn <= DAWN.low ? 0 : dawn >= DAWN.high ? 2 : 1 } },
            { x: 0, y: sunY, r: irid, lag, shift, share: Math.min(1, irid), full: irid >= 9, none: irid <= 0 });
          updateGrain(grainEffect, { opacity: 0 });
        },
      });
    }, 1500);
  }, { once: true });
}

// Delay helper retained for a couple of non-visual holds
function delay(ms){ return new Promise(res=>setTimeout(res, ms)); }

async function startStartupSequence(){
  const tl = gsap.timeline();
  // Build blinds overlay for a curtain-style reveal (skipped for reduced motion)
  let blindsWrap = null;
  let blindsStripes = null;
  if (!PREFERS_REDUCED_MOTION) {
    // blindsWrap = createBlindsOverlay();
    // blindsStripes = blindsWrap.querySelectorAll('.blinds-overlay__stripe');
    // Stripes start fully covering the screen (full width)
    // gsap.set(blindsStripes, { scaleX: 1 });
  }

  // Set initial lower values for reeded glass parameters at startup
  if (_reedEffect) {
    const U = _reedEffect.uniforms;
    // The pane starts further back than its place, with no clear strip down the middle; it comes forward to its
    // place as the head settles (phase 4), and the parts of the head behind it go behind the glass again.
    U.get('depthD0').value = INTRO_PANE.d0;
    U.get('depthD1').value = INTRO_PANE.d1;
    U.get('gradientStop1Distance').value = 0;
    U.get('gradientStop2Distance').value = 0.001;
    U.get('lens').value = reededParams.lens * 0.5;
  }

  // The half-open eyes glow a dim blue from the first frame (the per-frame loop sets their intensity; the
  // emissive colour sets the level) until the lights come on ('eyesOn').
  eyeMeshes.forEach(m => {
    if (!m.material) return;
    m.material.color.set(0x000000);
    m.material.emissive.setRGB(0, 0x53 / 255 * INTRO_EYE_GLOW, 0xED / 255 * INTRO_EYE_GLOW);
  });

  // Hide navigation elements initially for startup reveal
  const bottomBar = document.querySelector('.bottom-bar');
  const navbarLinks = document.querySelectorAll('.navbar__link');
  const navbarLogoHero = document.querySelector('.navbar__logo-hero'); // Hero logo for section 1
  const bottomBarLeft = document.querySelector('.bottom-bar__left');
  const bottomBarRight = document.querySelector('.bottom-bar__right');
  const perfHudEl = document.querySelector('.performance-hud');
  
  // Note: CSS already hides these with opacity: 0 and visibility: hidden
  // We just need to set GSAP initial states for the transforms
  gsap.set(navbarLinks, { opacity: 0, y: 8 });
  // Disable CSS transition on hero logo to prevent clash with GSAP animation
  if (navbarLogoHero) navbarLogoHero.style.transition = 'none';
  gsap.set(navbarLogoHero, { opacity: 0 }); // Only hide hero logo opacity (no scale transform)
  const homeLogo = document.querySelector('.home-logo__img'); // phones: the logo above the head (homeLogo.js moves its wrapper)
  gsap.set(homeLogo, { opacity: 0 });
  gsap.set(bottomBarLeft, { opacity: 0, x: -12 });
  gsap.set(bottomBarRight, { opacity: 0, x: 12 });
  // Prepare performance HUD for a subtle top-down fade-in
  if (perfHudEl) {
    gsap.set(perfHudEl, { opacity: 0, x: -8, visibility: 'hidden' });
    perfHudEl.style.transition = 'none'; // Disable CSS transition during GSAP animation
  }

  // Phase 1: Simple smooth fade reveal
  // Fade out loading overlay completely (including logo) while canvas and background fade in
  // Total duration of 0.8s for smooth, continuous transition
  tl.to(blackoutEl, { opacity: 0, duration: 0.8, ease: 'power2.inOut' }, 0);
  // Canvas fades in from transparent to opaque during same period
  tl.to(theCanvas, { opacity: 1, duration: 0.8, ease: 'power2.inOut' }, 0);
  // Remove DOM element after fade completes and re-enable scrolling
  tl.call(() => { 
    try { 
      // Re-enable scrolling
      scrollBlocked = false;
      
      blackoutEl?.remove(); 
      blackoutEl = null;
      
      // Re-enable scrolling after loading is complete
      // Desktop: smooth scroll manages body fixed/overflow
      // Touch devices: restore native scrolling explicitly
      if (IS_TOUCH_DEVICE) {
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.width = '';
        document.body.style.top = '';
      }
      if (typeof window.visualViewport !== 'undefined') {
        document.documentElement.style.overflow = '';
      }
      
      // Remove scroll prevention event listeners
      window.removeEventListener('scroll', preventScroll, { capture: true });
      window.removeEventListener('wheel', preventScroll, { capture: true });
      window.removeEventListener('touchmove', preventScroll, { capture: true });
      window.removeEventListener('keydown', preventKeyboardScroll, { capture: true });
      document.removeEventListener('scroll', preventScroll, { capture: true });
      
      // Reset scroll position to top
      window.scrollTo(0, 0);
      if (window.smoothScroll) {
        window.smoothScroll.scrollTarget = 0;
        window.smoothScroll.scrollCurrent = 0;
      }
    } catch {} 
  }, null, 0.8);

  // Fallback: ensure native scroll is restored on touch devices even if other code changes body styles
  setTimeout(() => {
    try {
      if (IS_TOUCH_DEVICE) {
        const cs = getComputedStyle(document.body);
        if (cs.position === 'fixed' || document.body.style.position === 'fixed') {
          document.body.style.overflow = '';
          document.body.style.position = '';
          document.body.style.width = '';
          document.body.style.top = '';
        }
      }
    } catch {}
  }, 1600);

  // Phase 2 setup at ~0.62s
  tl.call(() => {
    renderer.toneMappingExposure = INTRO_DARK.exposure; // dark: the room's lights are almost all off
    if (hueSatEffect) hueSatEffect.saturation = INTRO_DARK.saturation; // nearly grey until the lights come on
  }, null, INTRO_DARK.at);

  // The head's metal reflects the environment (the HDRI), which the room's lights don't dim: hold its reflection
  // down while the lights are off (not the eyes' own materials), and bring it back with them (at 'eyesOn').
  const introEnv = [];
  if (GLTFHead) {
    const eyeMats = new Set(eyeMeshes.map((m) => m.material));
    const seen = new Set();
    GLTFHead.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        if (!m || seen.has(m) || eyeMats.has(m) || m.envMapIntensity === undefined) continue;
        seen.add(m);
        introEnv.push({ m, to: m.envMapIntensity });
        m.envMapIntensity = m.envMapIntensity * INTRO_DARK.env;
      }
    });
  }

  // Phase 3: eyes on after 1s
  const EYES_OPEN_S = 0.35; // how long the eyes take to open
  const EYES_OVERLAP = 0.5; // the head's lift starts this share of the way back from the end of their opening
  tl.add('eyesOn', INTRO_DARK.at + INTRO_DARK.hold);
  
  // The eyes open as the lights come on
  tl.call(() => { if (headExpressions) headExpressions.openEyes(EYES_OPEN_S); }, null, 'eyesOn');
  // Restore exposure and saturation when lights turn on
  tl.to(renderer, { toneMappingExposure: 1.0, duration: 0.4, ease: 'power1.out' }, 'eyesOn');
  if (hueSatEffect) {
    tl.to(hueSatEffect, { saturation: -0.25, duration: 0.4, ease: 'power1.out' }, 'eyesOn');
  }
  for (const e of introEnv) tl.to(e.m, { envMapIntensity: e.to, duration: 0.4, ease: 'power1.out' }, 'eyesOn');
  // Bring in background red glows smoothly at the same moment
  tl.call(() => {
    try {
      if (_bgGrad && _bgGrad.material && _bgGrad.material.uniforms) {
        const u = _bgGrad.material.uniforms;
        // Animate via gsap on uniforms' value for smooth transition
        if (u.uGlowIntensity) gsap.to(u.uGlowIntensity, { value: _bgGlow1Default, duration: 0.6, ease: 'power1.out' });
        if (u.uGlow2Intensity) gsap.to(u.uGlow2Intensity, { value: _bgGlow2Default, duration: 0.6, ease: 'power1.out' });
        if (u.uStartDim) gsap.to(u.uStartDim, { value: 0, duration: 0.6, ease: 'power1.out' });
      }
    } catch (e) { /* ignore */ }
  }, null, 'eyesOn');
  
  eyeMeshes.forEach(m=>{
    // Adjust target eye intensity based on scroll position
    const baseTargetEI = 6; 
    const scrollAdjustedEI = baseTargetEI * (1.0 - (currentScrollProgress * 0.5)); // Apply scroll reduction if needed
    const targetEI = scrollAdjustedEI;
    
    const orig = (m.userData.eyeOriginalColor && m.userData.eyeOriginalColor.isColor) ? m.userData.eyeOriginalColor : new THREE.Color('#2C2C2C');
    tl.to(m.material, { emissiveIntensity: targetEI, duration: 0.12, ease: 'power1.out' }, 'eyesOn');
    tl.to(m.material.color, { r: orig.r, g: orig.g, b: orig.b, duration: 0.12, ease: 'none' }, 'eyesOn');
    // Restore emissive color to original bright blue
    tl.to(m.material.emissive, { r: 0, g: 0x53/255, b: 0xED/255, duration: 0.35, ease: 'power1.out' }, 'eyesOn'); // as the eyes open
  });

  // Match lights intensity ramp to eyes-on: 10% -> 100% over the same window
  allLights.forEach(l => {
    const finalI = lightFinalIntensities.get(l) ?? l.intensity;
    tl.to(l, { intensity: finalI, duration: 0.4, ease: 'power1.out' }, 'eyesOn');
  });

  // Reveal navigation elements with classy staggered animations at end of Phase 3
  tl.add('navReveal', 'eyesOn+=1.0'); // Start 1s after lights turn on
  
  // Bottom bar container fades in first
  tl.to(bottomBar, { 
    opacity: 1, 
    visibility: 'visible',
    duration: 1.2, // in seconds
    ease: 'power2.out' 
  }, 'navReveal');
  // Performance HUD fades in in parallel with bottom bar
  if (perfHudEl) {
    tl.to(perfHudEl, {
      opacity: 1,
      y: 0,
      duration: 1.8,
      ease: 'power2.out',
      delay: 0.6,
      onStart: () => { try { perfHudEl.style.visibility = 'visible'; } catch (e) {} },
      onComplete: () => { 
        try { 
          perfHudEl.classList.add('is-visible');
          perfHudEl.style.transition = ''; // Re-enable CSS transition after startup
        } catch (e) {} 
      }
    }, 'navReveal');
  }
  
  // Navbar links fade up with stagger (left to right)
  tl.to(navbarLinks, { 
    opacity: 1, 
    y: 0,
    duration: 1.2,
    ease: 'power2.out',
    stagger: 0.12 // 3x of 40ms
  }, 'navReveal+=0.24'); // 3x of 80ms
  
  // Hero logo fades in smoothly (only for section 1)
  tl.to(navbarLogoHero, { 
    opacity: 1,
    duration: 3.2,
    ease: 'power2.out',
    onComplete: () => {
      // Re-enable CSS transition after GSAP animation completes
      // This allows the scroll-based hiding/showing to work smoothly
      if (navbarLogoHero) navbarLogoHero.style.transition = '';
      // Clear inline opacity to let CSS take control
      gsap.set(navbarLogoHero, { clearProps: 'opacity' });
    }
  }, 'navReveal+=0.36'); // 3x of 120ms
  
  tl.to(homeLogo, { opacity: 1, duration: 2.4, ease: 'power2.out' }, 'navReveal+=0.36');

  // Bottom bar left section slides in from left
  tl.to(bottomBarLeft, { 
    opacity: 1, 
    x: 0,
    duration: 1.2,
    ease: 'power2.out'
  }, 'navReveal+=0.18'); // 3x of 60ms
  
  // Bottom bar right section slides in from right
  tl.to(bottomBarRight, { 
    opacity: 1, 
    x: 0,
    duration: 1.2,
    ease: 'power2.out'
  }, 'navReveal+=0.18'); // 3x of 60ms
  
  // Side strips (sideRail.js) draw in with the rest of the navigation.
  tl.call(() => window.__siteRail?.release(), null, 'navReveal+=0.45');

  // Phase 4: exposure/background 800ms after eyes
  // The head's lift starts (phase4 + 0.1 s) while the eyes are still opening: they take EYES_OPEN_S, so it
  // begins in their last half (EYES_OVERLAP), at 0.175 s. The pane, the lens, the exposure and the zoom follow it, as before.
  tl.add('phase4', `eyesOn+=${(EYES_OPEN_S * (1 - EYES_OVERLAP) - 0.1).toFixed(3)}`);
  // Keep exposure constant throughout scrolling
  const startupTargetExposure = baseExposure;
  tl.to(renderer, { toneMappingExposure: startupTargetExposure, duration: 1.6, ease: 'power1.inOut' }, 'phase4');
  // Background glows and opacity are already handled at 'eyesOn'

  // The pane comes forward to its place while the head settles (the same 1.2 s as the chin, below), and the clear
  // strip down the middle opens again.
  if (_reedEffect) {
    const U = _reedEffect.uniforms;
    const back = { duration: 1.2, ease: 'sine.inOut' };
    tl.to(U.get('depthD0'), { value: reededParams.depthD0, ...back }, 'phase4+=0.1');
    tl.to(U.get('depthD1'), { value: reededParams.depthD1, ...back }, 'phase4+=0.1');
    tl.to(U.get('gradientStop1Distance'), { value: reededParams.gradientStop1Distance, ...back }, 'phase4+=0.1');
    tl.to(U.get('gradientStop2Distance'), { value: reededParams.gradientStop2Distance, ...back }, 'phase4+=0.1');
    tl.to(U.get('lens'), { value: reededParams.lens, duration: 1.6, ease: 'power1.inOut' }, 'phase4');
  }

  // Phase 5: chin settle 100ms after Phase 4 starts
  if (chin) {
  // Sync camera zoom-out with chin settling to rest
  tl.to(chin.rotation, { x: Math.PI/2, duration: 1.2, ease: 'power1.inOut' }, 'phase4+=0.1');
  tl.to(camera, { zoom: 1.0, duration: 1.5, ease: 'power3.inOut', onUpdate: ()=> camera.updateProjectionMatrix() }, 'phase4+=0.1');
  
  // Enable head look immediately when chin finishes settling to rest pose
  tl.call(() => {
    if (!IS_TOUCH_DEVICE) {
      allowHeadLook = true;
      if (chin) startHeadLook(chin);
      startBreathing(); // the body's follow-through rides on this loop, so it starts with the head look
      // The face and the eyes come alive with the head (the hello, the reactions, the gaze), not at the intro's end.
      if (headExpressions) headExpressions.start();
      if (eyeLook) eyeLook.start();
    }
    showSceneThemeSwitch(); // light mode's switch appears as soon as the head responds
  }, null, 'phase4+=1.2'); // When chin animation has completed
  }

  // Mark startup complete when timeline ends
  await new Promise(res => tl.eventCallback('onComplete', () => res()));
  startupActive = false;
  // Lets the router scroll back to a project card once the intro (which pins the page to the top) is over.
  window.__startupDone = true;
  window.dispatchEvent(new Event('portfolio:startup-done'));
  showSceneThemeSwitch(); // (already up on desktop; this covers touch devices and a missing chin)
  if (headExpressions) headExpressions.start(); // (already started on desktop with the head look; touch devices here)
  if (eyeLook) eyeLook.start();
  

  // Apply scroll-based wind speed if we're in the final section
  if (mixer && currentScrollProgress > 0.5) {
    const finalSectionProgress = (currentScrollProgress - 0.5) * 2.0; // 0-1 in final section only
    const windSpeedMultiplier = 1.0 - (finalSectionProgress * 0.5);
    mixer.timeScale = WIND_BASE_TS * windSpeedMultiplier;
  }

  // Start breathing animation and touch device head look after startup
  if (IS_TOUCH_DEVICE) {
    allowHeadLook = false;
    // Keep head centered and run only breathing updates on touch devices
    startBreathingOnly();
  }
  startBreathing();
}

let _themeSwitchShown = false;
function showSceneThemeSwitch() {
  if (_themeSwitchShown) return;
  _themeSwitchShown = true;
  sceneTheme.show(); // the modes' temporary switch
  if (EYE_SWITCH) import('./eyeSwitch.js').then((m) => m.createEyeSwitch(), (e) => console.warn('The eye switch did not load', e));
  if (FACE_RIG && _faceRigHost) {
    import('./faceRigEditor.js').then((m) => m.createFaceRigEditor(faceRig, _faceRigHost), (e) => console.warn('The face rig did not load', e));
  }
}

// Breathing (and the body's follow-through) begins once; a second call leaves it running.
function startBreathing() {
  if (allowBreathing) return;
  _shoulderStartMs = Date.now();
  _chinBreathActive = false;
  _chinGain = 0;
  _chinStartMs = null;
  allowBreathing = true;
}

// Add Intersection Observer for curtains block (bottom-bar) to adjust exposure
let curtainsBlock = document.querySelector('.bottom-bar');
if (curtainsBlock) {
  let observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      let targetExposure = entry.isIntersecting ? baseExposure * 0.5 : baseExposure;
      gsap.to(renderer, { toneMappingExposure: targetExposure, duration: 1.2, ease: 'power2.out' });
    });
  }, { threshold: 0.5 });
  observer.observe(curtainsBlock);
}

// Expose pause/resume functions and timeout variables for performance optimization
window.pauseAnimation = pauseAnimation;
window.resumeAnimation = resumeAnimation;
window.animationPauseTimeout = null;
window.animationResumeTimeout = null;

// ---------- Music ----------
// A play/pause button (bottom left). Paused it shows a play triangle and "Play music"; playing, four level
// bars follow the music. Volume follows the scroll (quieter while reading), music pauses while a project is
// open or the tab is hidden, and resumes afterwards if it was playing.
bgAudio = null;
isAudioPlaying = false;
audioContext = null;
analyser = null;
gainNode = null;
dataArray = null;
let audioLoaded = false;
let volumeOverride = null; // When set (0..1), overrides scroll-based target during fades
let musicButton = null;
let musicWaves = [];
let musicWaveRaf = 0;
let musicPauseTimer = 0;
let pausedForProject = false;
let pausedForHidden = false;
const AUDIO_FADE_MS = 1200; // Smooth fade duration for play/pause
const VOLUME_SMOOTH_TC = AUDIO_FADE_MS / 1000 / 3; // ~3 time constants ~= fade duration

function setMusicState(state) {
  if (!musicButton) return;
  musicButton.dataset.state = state;
  const playing = state === 'playing';
  musicButton.setAttribute('aria-pressed', String(playing));
  musicButton.setAttribute('aria-label', playing ? 'Pause music' : 'Play music');
  musicButton.title = playing ? 'Pause music' : 'Play music';
}

function initMusic() {
  musicButton = document.getElementById('music-toggle');
  if (!musicButton) return;
  musicWaves = ['a', 'b', 'c'].map((k) => musicButton.querySelector(`.music-wave__${k}`));
  startMusicWave();

  bgAudio = new Audio(bgAudioUrl);
  bgAudio.loop = true;
  bgAudio.preload = 'metadata'; // the full file loads on first play
  bgAudio.crossOrigin = 'anonymous';
  bgAudio.addEventListener('canplay', () => { audioLoaded = true; }, { once: true });

  musicButton.addEventListener('click', () => {
    if (isAudioPlaying) { pausedForProject = false; pausedForHidden = false; pauseMusic(); }
    else startMusic();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isAudioPlaying) { pausedForHidden = true; pauseMusic(); }
    else if (!document.hidden && pausedForHidden && !window.__projectOverlayOpen) { pausedForHidden = false; startMusic(); }
  });

  // The router pauses the music while a project is open and resumes it on the way back.
  window.__music = {
    pauseForProject() { if (isAudioPlaying) { pausedForProject = true; pauseMusic(); } },
    resumeAfterProject() { if (pausedForProject) { pausedForProject = false; startMusic(); } },
  };
  setMusicState('idle');
}

function setupAudioContext() {
  if (audioContext) return;
  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = musicReactiveConfig.fftSize || 256;
    gainNode = audioContext.createGain();
    gainNode.gain.value = 0.0; // start muted; fade in on play
    const source = audioContext.createMediaElementSource(bgAudio);
    // source -> gain -> analyser -> destination
    source.connect(gainNode);
    gainNode.connect(analyser);
    analyser.connect(audioContext.destination);
    dataArray = new Uint8Array(analyser.frequencyBinCount);
  } catch (e) {
    console.warn('Web Audio API not supported:', e);
  }
}

function startMusic() {
  if (!bgAudio) return;
  clearTimeout(musicPauseTimer);
  if (!audioContext) setupAudioContext();
  if (!audioLoaded) setMusicState('loading');
  // play() first, inside the click, so mobile browsers allow it; it buffers and starts when it can.
  const playing = bgAudio.play();
  try { audioContext && audioContext.resume(); } catch {}
  Promise.resolve(playing)
    .then(() => {
      audioLoaded = true;
      isAudioPlaying = true;
      volumeOverride = null;
      if (audioContext && gainNode) {
        try { gainNode.gain.setTargetAtTime(Math.max(0, Math.min(1, targetMusicVolume)), audioContext.currentTime, VOLUME_SMOOTH_TC); } catch {}
      }
      setMusicState('playing');
    })
    .catch((e) => {
      console.warn('Background audio failed to play:', e);
      setMusicState('paused');
    });
}

function pauseMusic() {
  isAudioPlaying = false;
  setMusicState('paused');
  if (!audioContext || !gainNode) { try { bgAudio.pause(); } catch {} return; }
  try {
    volumeOverride = 0.0;
    gainNode.gain.setTargetAtTime(0.0, audioContext.currentTime, VOLUME_SMOOTH_TC);
  } catch {}
  clearTimeout(musicPauseTimer);
  musicPauseTimer = setTimeout(() => {
    if (isAudioPlaying) return;
    try {
      bgAudio.pause();
      gainNode.gain.setValueAtTime(0.0, audioContext.currentTime);
    } catch {}
  }, AUDIO_FADE_MS + 30);
}

// Four bars from four frequency bands, eased, scaled by the scroll-based range (quieter sections move less).
// The button's waveform: three soft sine strands in a 56×28 box, tapering to the ends.
// Not playing: low and slowly drifting, so it reads as sound waiting to be switched on.
// Playing: each strand's height follows a band of the music (bass, mids, highs) and it flows faster.
const WAVE_W = 56, WAVE_H = 28, WAVE_POINTS = 29;
const WAVE_STRANDS = [
  { band: [1, 5], k: 0.30, speed: 2.4, gain: 11, rest: 1.8 },   // white, bass
  { band: [5, 16], k: 0.44, speed: 3.4, gain: 8, rest: 1.2 },   // red, mids
  { band: [16, 48], k: 0.22, speed: 1.6, gain: 6, rest: 2.4 },  // faint, highs
];
const waveAmp = WAVE_STRANDS.map((w) => w.rest);
const wavePhase = [0, 1.7, 3.3];
let waveLastT = 0;
// How often the strands are drawn (ms): at most 60 times a second with music, and 20 at rest, where they drift about a
// pixel a second. Each drawing has the browser lay out, paint and upload the button again, so at every frame of a fast
// screen it was work without end, scrolling or not.
const WAVE_EVERY = { playing: 14, rest: 45 };

function waveLevel(band) {
  if (!isAudioPlaying || !analyser || !dataArray) return 0;
  let sum = 0;
  for (let k = band[0]; k < band[1] && k < dataArray.length; k++) sum += dataArray[k];
  return sum / ((band[1] - band[0]) * 255);
}

function drawMusicWave(t) {
  musicWaveRaf = requestAnimationFrame(drawMusicWave);
  if (document.hidden || window.__projectOverlayOpen || !musicWaves.length) { waveLastT = t; return; }
  if (waveLastT && t - waveLastT < (isAudioPlaying ? WAVE_EVERY.playing : WAVE_EVERY.rest)) return;
  const dt = Math.min(0.05, (t - (waveLastT || t)) / 1000);
  waveLastT = t;
  if (isAudioPlaying && analyser && dataArray) analyser.getByteFrequencyData(dataArray);
  const loading = musicButton && musicButton.dataset.state === 'loading';
  WAVE_STRANDS.forEach((w, i) => {
    const playing = isAudioPlaying;
    // Quieter sections move the strands less, as the volume drops.
    const target = playing
      ? w.rest + Math.min(1, waveLevel(w.band) * 1.3) * w.gain * (0.55 + 0.45 * currentVisualizerRange)
      : (loading ? w.rest * 1.6 : w.rest) * (1 + 0.25 * Math.sin(t / 900 + i));
    waveAmp[i] += (target - waveAmp[i]) * Math.min(1, dt * (playing ? 14 : 4));
    wavePhase[i] += dt * (playing ? w.speed : w.speed * 0.18);
    let d = '';
    for (let n = 0; n < WAVE_POINTS; n++) {
      const u = n / (WAVE_POINTS - 1);
      const x = u * WAVE_W;
      const env = Math.pow(Math.sin(Math.PI * u), 1.4);
      const y = WAVE_H / 2 + waveAmp[i] * env * Math.sin(x * w.k + wavePhase[i]);
      d += (n ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(2);
    }
    if (musicWaves[i]) musicWaves[i].setAttribute('d', d);
  });
}

function startMusicWave() {
  if (!musicWaveRaf) musicWaveRaf = requestAnimationFrame(drawMusicWave);
}

setTimeout(initMusic, 100);

// Debug: expose audio loading state
window.__audioDebug = {
  get state() {
    return {
      audioLoaded,
      isPlaying: isAudioPlaying,
      canPlayThrough: bgAudio ? bgAudio.readyState >= 3 : false,
      downloadProgress: bgAudio ? `${Math.round((bgAudio.buffered.length > 0 ? bgAudio.buffered.end(bgAudio.buffered.length - 1) / bgAudio.duration : 0) * 100)}%` : 'N/A'
    };
  },
  get duration() { return bgAudio ? bgAudio.duration : 'N/A'; },
  get currentTime() { return bgAudio ? bgAudio.currentTime : 'N/A'; }
};
