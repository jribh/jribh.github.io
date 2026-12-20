// Embers: a few sparks rising across the scene, as above a fire, leaning with the same wind as the hair.
//
// Two layers from one shader, both always behind the face. The back layer is in the scene itself, so it is drawn
// under the fluted glass (the reeds bend and frost it), at depths behind the head, some among the hair. The front
// layer is a handful of larger, softer sparks, drawn after the glass in a small pass of its own (as section 2's
// words are, sceneText.js), so they read as nearer than the glass; the scene's depth hides them where the head is.
// They rise slowly but erratically, as embers do: each jerks left and right and sometimes drops on a path of its
// own, at speeds that vary a lot, in the middle three fifths of the screen and never in its top quarter.
//
// Each spark is one instanced quad, a short streak along its path, and the path is worked out in the vertex shader
// from the time, so a frame only sets a few uniforms: one draw call per layer, no per-spark work on the CPU. The
// quads are a few pixels across and blend additively, so the fill cost is small.
//
// The wind: the hair's Wind clip moves its strands; the tips' sway (in the head's own frame, so the head's look
// doesn't count) is measured each frame, eased over about a second, and leans the sparks a little, more the higher
// they've risen. Their
// clock runs at the wind's speed, so when the wind eases further down the page they slow with it.
//
// main.js sets how many show (amount: by section and the scene's calm; dim: none in light mode) and hides the back layer during
// its depth pass: a spark there would stand in front of everything for the glass and the scene's type.
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { iridUniforms, IRID_COVER_GLSL } from './iridescence.js';

// Counts per layer. Phones and tablets draw fewer; the lower quality tiers (main.js) drop some more.
const COUNT = { back: 60, front: 9 };
const COUNT_TOUCH = { back: 32, front: 5 };

// Per layer, in world units (the camera sees 32 units of height on desktop, 48 on phones) unless said otherwise.
const LOOK = {
  back: {
    width: 0.1, length: 0.55,   // the streak's size (× each spark's own size, 0.65–1.1)
    alpha: 1,
    soft: 0.35,                 // how much of the quad's width is the soft edge (0 hard .. 1 all soft)
    speed: [1 / 26, 1 / 8],     // lives per second (each spark rises one life's height per life), weighted slow
    wander: 1.5,                // world units: how far a spark's path jerks from side to side
    flutter: 1.4,               // world units: how far it jerks up and down (enough that it sometimes drops)
    spread: 0.24,               // how far across they start, × the view's width either side of the middle (none
                                //   ever show in the outer 20% each side: the shader fades them out there)
    lift: 0.22,                 // how much of the page's own movement the sparks take as it scrolls (they're far)
    wind: 0.7,                  // world units the wind leans a spark by the top of its rise
    z: [-36, -8],               // depth: all behind the face (its front at z ≈ 10), some among the hair
  },
  front: {
    width: 0.13, length: 0.7,
    alpha: 0.8,
    soft: 0.75,
    speed: [1 / 16, 1 / 6],
    wander: 1.9,
    flutter: 1.6,
    spread: 0.24,
    lift: 0.6,
    wind: 1.1,
    z: [-8, -8], // not drawn at this depth (they're after the glass), but hidden where the head is nearer than it
  },
};

// Hot to cool along a spark's life: yellow-white, orange, a dull red.
const HOT = 0xFFD27A, WARM = 0xFF7A1F, COOL = 0xB3260C;
// Where section 2's iridescent light has reached them (iridescence.js): spectral glitter instead, white when young, each
// spark then a colour of its own (the fragment shader), a little cyan as it fades.
const HOT_I = 0xFFFFFF, COOL_I = 0x6FD3E3;

// A small seeded random, so the sparks are the same on every visit.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const vert = /* glsl */`
  attribute vec4 aA;  // x: the spark's place across (-1..1), y: its phase (0..1), z: lives per second, w: size
  attribute vec4 aB;  // x: depth (world), y: flicker rate (rad/s), z: a random angle (its path's shape), w: how far it rises (× the view)
  uniform float uTime;
  uniform float uLift;      // world units the page's scroll has carried the sparks up
  uniform float uWind;      // the hair's sway, -1..1 (eased: a lean)
  uniform float uWindAmp, uSpread, uWander, uFlutter;
  uniform vec2 uCenter, uView; // the view's middle and size, world
  uniform float uWidth, uLength;
  uniform float uPx;        // world units per device pixel
  varying vec2 vQ;
  varying float vAlpha;
  varying float vLife;
  varying vec2 vScreen;
  varying float vTint;
  ${IRID_COVER_GLSL}

  float hash(float n) { return fract(sin(n) * 43758.5453); }

  // Smooth value noise along a line, -1..1: random heights at whole numbers, eased between them, so a path built
  // from it turns at irregular moments rather than waving.
  float noise(float t) {
    float i = floor(t), f = fract(t);
    return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)) * 2.0 - 1.0;
  }

  // Where a spark is at a point in its life, about its own start: rising on the whole, but jerked about as a real
  // ember is by the air: sideways by two layers of noise (a slow drift that turns now and then, quick jinks on top),
  // and up and down by a quicker one, strong enough that it sometimes stalls or drops before rising again. Each
  // spark reads its own stretch of the noise, so no two move alike. It leans with the wind too.
  vec2 path(float life, float rise, float s1, float s2, float s3, float fx, float fy) {
    float jy = noise(life * fy + s3) - noise(s3);
    float y = rise * (life - 0.18 * life * life) + uFlutter * jy * (0.4 + life);
    float jx = noise(life * fx + s1) + 0.45 * noise(life * fx * 2.7 + s2);
    jx -= noise(s1) + 0.45 * noise(s2);
    float x = uWander * jx * (0.35 + life) + uWind * uWindAmp * life * life;
    return vec2(x, y);
  }

  void main() {
    float rise = uView.y * aB.w;
    // Scrolling the page moves each spark on along its own path (a parallax). Adding the scroll to its height
    // instead moved the whole crowd together, and at some depths down the page off the part of the screen they show in.
    float life = fract(uTime * aA.z + aA.y + uLift / rise);
    float H = uView.y * 1.25; // the height their fades are measured against

    // This spark's own stretch of noise, and how often it turns: a few times to a dozen times a life sideways
    // (lives are 6–26 s), more often up and down.
    float s1 = aB.z * 17.0, s2 = aB.z * 29.0 + 50.0, s3 = aB.z * 41.0 + 100.0;
    float fx = 5.0 + 7.0 * hash(aB.z * 3.1), fy = 9.0 + 8.0 * hash(aB.z * 5.7 + 1.3);
    vec2 q = path(life, rise, s1, s2, s3, fx, fy);
    // The streak lies along its movement (a step back along the path).
    vec2 q0 = path(max(0.0, life - 0.004), rise, s1, s2, s3, fx, fy);
    vec2 dir = normalize(q - q0 + vec2(0.0, 1e-4));
    vec2 side = vec2(dir.y, -dir.x); // (this way round, the quad keeps its winding: its front faces the camera)

    float band = q.y; // height above where they start, 0.05 of the view above the screen's bottom
    float y = band + 0.05 * uView.y;
    float x = aA.x * uSpread * uView.x + q.x + 0.05 * sin(uTime * 6.0 + aB.z * 4.0); // and a faint shimmer
    vec2 c = vec2(uCenter.x + x, uCenter.y - 0.5 * uView.y + y);

    // Never thinner than about two pixels (it would shimmer); a thinner one is drawn fainter instead.
    float wantW = uWidth * aA.w;
    float w = max(wantW, 2.2 * uPx);
    float len = max(uLength * aA.w * (0.7 + 0.3 * life), 3.0 * w);
    vec2 p = c + side * position.x * w + dir * position.y * len;
    vQ = position.xy * 2.0;

    // Fades in as it rises clear of the bust and out as it cools, flickers, and keeps to the lower three quarters
    // of the screen: fewer low down (the bust, the bottom blur and the nav are there) and none in the top quarter.
    float a = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.6, 1.0, life));
    a *= smoothstep(0.0, 0.1 * H, band) * (1.0 - smoothstep(0.85 * H, H, band));
    a *= 0.72 + 0.28 * sin(uTime * aB.y + 6.2831 * aA.y);
    a *= 1.0 - 0.3 * aA.x * aA.x; // fainter towards the sides
    // None in the outer fifth of the screen on either side, wherever its path takes it.
    a *= 1.0 - smoothstep(0.24, 0.3, abs(c.x - uCenter.x) / uView.x);
    float ys = y / uView.y; // 0 at the bottom of the screen, 1 at the top
    a *= smoothstep(0.06, 0.22, ys) * (1.0 - smoothstep(0.58, 0.75, ys));
    a *= wantW / w;
    vAlpha = a;
    vLife = life;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, aB.x, 1.0);
    vScreen = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
    vec3 edge;
    vTint = iridCover(vScreen * uIridRes, 0.05, edge);
  }
`;
const frag = /* glsl */`
  #include <packing>
  uniform vec3 uHot, uWarm, uCool, uHotI, uCoolI;
  uniform float uOpacity, uSoft;
  uniform sampler2D tDepth;            // the scene's depth (RGBADepthPacking), for the front layer
  uniform float uHasDepth, uNear, uFar, uDist;
  varying vec2 vQ;
  varying float vAlpha;
  varying float vLife;
  varying vec2 vScreen;
  varying float vTint;
  void main() {
    // A soft capsule: rounded across, tapering towards its tail.
    float across = 1.0 - smoothstep(1.0 - uSoft, 1.0, abs(vQ.x));
    float along = 1.0 - smoothstep(0.35, 1.0, abs(vQ.y));
    float a = across * along * vAlpha * uOpacity;
    if (a < 0.004) discard;
    // The front layer is drawn after the glass, so the scene's depth says where the head is in front of it.
    if (uHasDepth > 0.5) {
      float d = -orthographicDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, vScreen)), uNear, uFar);
      if (d < uDist) discard;
    }
    vec3 col = mix(uHot * 1.35, uWarm * 1.15, smoothstep(0.05, 0.45, vLife));
    col = mix(col, uCool, smoothstep(0.5, 1.0, vLife));
    if (vTint > 0.001) {
      // In the iridescent light: glitter, each spark its own colour of the spectrum (by where it is and how old), turning
      // as it rises, white-hot when young; greens turned to aqua as in iridescence.js.
      vec3 sp = 0.5 + 0.5 * cos(6.2831853 * (vLife * 0.9 + vScreen.x * 2.3 + vScreen.y * 0.8 + vec3(0.0, 0.33, 0.67)));
      float ex = max(0.0, sp.g - max(sp.r, sp.b));
      sp.g -= 0.75 * ex; sp.b += 0.55 * ex;
      vec3 gl = mix(uHotI * 1.3, sp * 1.35 + 0.15, smoothstep(0.03, 0.3, vLife));
      col = mix(col, mix(gl, uCoolI, 0.4 * smoothstep(0.7, 1.0, vLife)), vTint);
    }
    gl_FragColor = vec4(col, a);
  }
`;

function makeLayer(n, look, seed) {
  const r = rng(seed);
  const aA = new Float32Array(n * 4), aB = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1;
    const x = Math.sign(u) * Math.pow(Math.abs(u), 1.4); // -1..1, denser in the middle than at the sides
    const speed = look.speed[0] + (look.speed[1] - look.speed[0]) * Math.pow(r(), 1.6); // mostly slow, a few quick
    const size = 0.65 + 0.45 * r() * r();
    aA.set([x, r(), speed, size], i * 4);
    const z = look.z[0] + (look.z[1] - look.z[0]) * r();
    // Most die part-way up, so the sparks gather low and in the middle; a few reach the top.
    const reach = 0.55 + 0.45 * Math.pow(r(), 1.3);
    aB.set([z, 7 + 14 * r(), r() * 6.2831, reach], i * 4);
  }
  const geo = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  geo.index = plane.index;
  geo.setAttribute('position', plane.attributes.position);
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(aA, 4));
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4));
  geo.instanceCount = n;
  const uniforms = {
    uTime: { value: 0 }, uLift: { value: 0 }, uWind: { value: 0 },
    uWindAmp: { value: look.wind }, uSpread: { value: look.spread }, uWander: { value: look.wander }, uFlutter: { value: look.flutter },
    uCenter: { value: new THREE.Vector2() }, uView: { value: new THREE.Vector2(1, 1) },
    uWidth: { value: look.width }, uLength: { value: look.length }, uPx: { value: 0.03 },
    uHot: { value: new THREE.Color(HOT) }, uWarm: { value: new THREE.Color(WARM) }, uCool: { value: new THREE.Color(COOL) },
    uHotI: { value: new THREE.Color(HOT_I) }, uCoolI: { value: new THREE.Color(COOL_I) }, ...iridUniforms,
    uOpacity: { value: 0 }, uSoft: { value: look.soft },
    tDepth: { value: null }, uHasDepth: { value: 0 }, uNear: { value: 1 }, uFar: { value: 400 }, uDist: { value: 1e9 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = 'Embers';
  return { mesh, uniforms, geo, n, look };
}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene            the 3D scene (the back layer goes in it)
 * @param {THREE.OrthographicCamera} o.camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => (THREE.WebGLRenderTarget|null)} [o.getDepthTarget]  the scene's depth (main.js): the front layer hides behind the head
 * @param {boolean} [o.touch]              a phone or tablet: fewer sparks
 */
export function createEmbers({ scene, camera, renderer, getDepthTarget = () => null, touch = false }) {
  const counts = touch ? COUNT_TOUCH : COUNT;
  const back = makeLayer(counts.back, LOOK.back, 7);
  back.mesh.renderOrder = 0.5; // after the head's solid parts, before those that turn to glass (main.js): seen through them
  back.mesh.visible = false;
  scene.add(back.mesh);
  // The front layer has no depth: it is over everything, the head included.
  const front = makeLayer(counts.front, LOOK.front, 23);
  front.mesh.material.depthTest = false;
  const frontScene = new THREE.Scene();
  frontScene.add(front.mesh);
  const pass = new RenderPass(frontScene, camera);
  pass.clear = false;
  pass.enabled = false;
  const layers = [back, front];

  // The wind, from the hair's strand tips (setWindSource).
  const wind = { tips: [], ref: null, mean: new THREE.Vector3(), dev: 0, value: 0, primed: false };
  const _inv = new THREE.Matrix4(), _rot = new THREE.Matrix3(), _v = new THREE.Vector3(), _sum = new THREE.Vector3();

  /** The hair's Wind clip and the bone its strands ride on: the sparks follow the strand tips' sway. */
  function setWindSource(model, clip, ref) {
    if (!model || !clip) return;
    const nodes = new Set();
    for (const track of clip.tracks) {
      try {
        const { nodeName } = THREE.PropertyBinding.parseTrackName(track.name);
        const node = THREE.PropertyBinding.findNode(model, nodeName);
        if (node) nodes.add(node);
      } catch {}
    }
    // The tips: the animated bones with no animated bone below them.
    wind.tips = [...nodes].filter((n) => !n.children.some((c) => nodes.has(c)));
    wind.ref = ref || model;
    wind.primed = false;
  }

  function stepWind(dt) {
    if (!wind.tips.length || !wind.ref) return;
    // The tips' mean place in the head's frame (its look moves the hair too, which isn't wind) ...
    _inv.copy(wind.ref.matrixWorld).invert();
    _sum.set(0, 0, 0);
    for (const tip of wind.tips) _sum.add(_v.setFromMatrixPosition(tip.matrixWorld).applyMatrix4(_inv));
    _sum.multiplyScalar(1 / wind.tips.length);
    if (!wind.primed) { wind.mean.copy(_sum); wind.primed = true; }
    // ... against where they've been on average lately, turned back into the world: across the screen is the push.
    wind.mean.lerp(_sum, 1 - Math.exp(-dt / 3));
    _v.subVectors(_sum, wind.mean).applyMatrix3(_rot.setFromMatrix4(wind.ref.matrixWorld));
    const dx = _v.x;
    wind.dev += (Math.abs(dx) - wind.dev) * (1 - Math.exp(-dt / 4));
    const target = Math.max(-1, Math.min(1, dx / (2.2 * wind.dev + 1e-6)));
    wind.value += (target - wind.value) * (1 - Math.exp(-dt / 1.2)); // slow: a lean, not a flutter
  }

  let time = 0, shown = 0, level = 0;
  const _size = new THREE.Vector2();


  /**
   * Per frame.
   * @param {object} s
   * @param {number} s.dt          seconds since the last frame
   * @param {number} s.windSpeed   the wind's speed (the Wind clip's time scale, 1 at full)
   * @param {number} s.amount      how much they show, 0..1 (main.js: by section, calm), eased here
   * @param {number} [s.dim]       a further 0..1 applied at once (light mode's change: none are left once it's light)
   * @param {number} s.scroll      world units the page has moved (for the parallax)
   * @param {number} [s.shiftX]    world units the head has moved sideways (contact's turn): the sparks go with it
   * @param {number} [s.quality]   the scene's quality tier (0 best .. 3)
   */
  function update({ dt, windSpeed = 1, amount = 1, dim = 1, scroll = 0, shiftX = 0, quality = 0 }) {
    dt = Math.min(0.1, Math.max(0, dt || 0));
    // Eased, so a change of section or a light-mode switch fades them rather than cutting.
    shown += (amount - shown) * (1 - Math.exp(-dt / 0.6));
    if (Math.abs(shown - amount) < 0.002) shown = amount;
    level = shown * dim;
    const on = level > 0.004;
    back.mesh.visible = on;
    pass.enabled = on;
    if (!on) return;
    time += dt * windSpeed;
    stepWind(dt);
    const zoom = camera.zoom || 1;
    const viewW = (camera.right - camera.left) / zoom, viewH = (camera.top - camera.bottom) / zoom;
    // Their middle (where they gather, and the band outside which they fade) follows the head across.
    const cx = camera.position.x + (camera.left + camera.right) / 2 + shiftX;
    const cy = camera.position.y + (camera.top + camera.bottom) / 2;
    const px = viewH / Math.max(1, renderer.getDrawingBufferSize(_size).y);
    const keep = [1, 0.85, 0.7, 0.55][Math.max(0, Math.min(3, quality | 0))];
    for (const L of layers) {
      const u = L.uniforms;
      u.uTime.value = time;
      u.uWind.value = wind.value;
      u.uLift.value = scroll * L.look.lift;
      u.uCenter.value.set(cx, cy);
      u.uView.value.set(viewW, viewH);
      u.uPx.value = px;
      u.uOpacity.value = level * L.look.alpha;
      L.geo.instanceCount = Math.max(1, Math.round(L.n * keep));
    }
    {
      const depth = getDepthTarget();
      const u = front.uniforms;
      u.tDepth.value = depth ? depth.texture : null;
      u.uHasDepth.value = depth ? 1 : 0;
      u.uNear.value = camera.near; u.uFar.value = camera.far;
      u.uDist.value = camera.position.z - LOOK.front.z[0];
    }
  }

  /** Compiles both layers' shaders ahead of their first frame (main.js, under the loading screen). */
  function prewarm() {
    try {
      const v = back.mesh.visible;
      back.mesh.visible = true;
      renderer.compile(frontScene, camera);
      const s = new THREE.Scene();
      s.add(back.mesh);
      renderer.compile(s, camera);
      scene.add(back.mesh);
      back.mesh.visible = v;
    } catch {}
  }

  const api = { pass, backMesh: back.mesh, update, setWindSource, prewarm };
  // Console helper: window.__embers.status (how much shows, the wind, how many tips it reads).
  window.__embers = { get status() { return { shown: +level.toFixed(3), wind: +wind.value.toFixed(3), tips: wind.tips.length, time: +time.toFixed(2) }; } };
  return api;
}
