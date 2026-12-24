// The sparks' looks, paths and colours (embers.js explains them), as numbers and shader text without the 3D library: for the
// scene and for the phones' filmed one (phone/sparks.js).
import { IRID_COVER_GLSL } from './iridGLSL.js';

// Counts per layer. Phones and tablets draw fewer; the lower quality tiers (main.js) drop some more.
export const COUNT = { back: 60, front: 9 };
export const COUNT_TOUCH = { back: 32, front: 5 };

// Per layer, in world units (the camera sees 32 units of height on desktop, 48 on phones) unless said otherwise.
export const LOOK = {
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
export const HOT = 0xFFD27A, WARM = 0xFF7A1F, COOL = 0xB3260C;
// Inside section 2's sun (iridescence.js): white-hot, a pale amber as they fade.
export const HOT_I = 0xFFFFFF, COOL_I = 0xFFD9A8;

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

export const vert = /* glsl */`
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
export const frag = /* glsl */`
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
      // Inside the sun they are white-hot, or they would be lost on it.
      col = mix(col, mix(uHotI, uCoolI, smoothstep(0.2, 1.0, vLife)), vTint);
    }
    gl_FragColor = vec4(col, a);
  }
`;

/** Each spark's own numbers (aA, aB in the shader): the same on every visit. */
export function seeds(n, look, seed) {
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
  return { aA, aB };
}
