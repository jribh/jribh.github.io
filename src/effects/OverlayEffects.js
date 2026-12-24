import * as THREE from 'three';
import { Effect, EffectPass, Pass, KawaseBlurPass, KernelSize } from 'postprocessing';
import { iridUniforms, REED_RELIEF_GLSL } from '../iridescence.js';

// ---------------- Fluted glass ----------------
//
// A reeded pane between the head and what's behind it: fine, close reeds, soft and a little dense. Each reed is a
// cylindrical lens, and shows a squeezed copy of a strip of the scene wider than itself, so features repeat from reed to
// reed and slanted edges break into a sawtooth. Between two reeds the surface rounds through a valley rather than meeting
// in a crease: there each reed's view melts into its neighbour's, and the shading runs on from one to the next. The shading
// is gentle and multiplicative (a flat dark background stays clean), and the sheen shows on bright content.
// (Wider reeds, a hard crease and hardly any frost were tried, as truer to real glass: the user missed the density.)
// The exception is the edge of section 2's sun, one hard line across a plain wall: melted, it read as a blurred sun. Close
// to it the valleys close to creases and the frost halves (nearSun), so it steps cleanly from reed to reed.
// A whole number of reeds fits each half of the screen: a valley falls on the middle (where the pane splits) and
// on both edges, so no reed is ever cut.
//
// The pane is also frosted, by an amount main.js sets from the scroll: light on the landing screen, deeper from section 2
// on, deepest where it covers the face behind copy. Frost is a real blur, read from a pyramid of blurred copies of the
// picture made each frame (BlurPyramidPass) and seen through each reed, with a fine pebbled surface that nudges what each
// point sees and catches small glints, and a little more of it away from the middle of the screen.
//
// Where it applies: on the landing screen, from a little way out of the middle of the screen and only to what's
// behind the pane (by depth); as the page scrolls on, it comes in front of everything, left half first
// (split-screen), then the right. Inside section 2's sun the pane stands further back, behind all the hair and in front
// of the room (SUN_PANE): the sun's edge breaks along the reeds, and the hair comes clear of them as its light arrives.

export const reededParams = {
  enabled: true,
  // Landing screen: clear within gradientStop1Distance of the middle, full from gradientStop2Distance.
  gradientStop1Distance: 0.05,
  gradientStop2Distance: 0.22,
  // Depth (distance from the camera) where the pane is: nearer than depthD0 is in front of it, beyond depthD1
  // behind. The camera is at z 200; the background plane at z −80 is 280 away.
  depthD0: 198.5,
  depthD1: 201.5,
  // The glass's own shading: overall, and on the empty background behind the head (where it read as a film).
  matteStrength: 0.8,
  matteBackground: 0.35,
  bgDepthStart: 250.0,
  bgDepthEnd: 275.0,
  // Reeds
  fluteWidth: 1.15,   // vw, within fluteMinPx..fluteMaxPx; × the scroll's own share (main.js, FLUTE_SCALES)
  fluteMinPx: 9,      // phones: finer reeds shimmer at that size
  fluteMaxPx: 30,
  lens: 1.15,         // each reed shows a strip (1 + lens) times its own width, squeezed into it
  soft: 1.5,          // px of softness across the reeds at full effect (grows with the scroll)
  shade: 0.6,         // cylindrical shading across each reed (0..1)
  spec: 0.45,         // soft sheen on the lit side of each reed, over bright content (0..1)
  valley: 0.42,       // share of each half reed over which it melts into its neighbour (0: a hard crease)
  groove: 0.14,       // soft shadow in the valley between two reeds (0..1)
  // Frost: 0..1, set from the scroll each frame (main.js, frostForScroll)
  frost: 0.16,
  pebblePx: 3.4,      // size of the frosted surface's grain
  // Controls
  depthMaskDebug: false,  // true: show what's behind the pane (white) and in front (black)
  splitScreenMode: false,
  splitScreenBoundary: 0.5,
};

function computeFluteWidthPx(params, canvasWidthPx){
  const w = Math.max(canvasWidthPx || 0, 1);
  const v = w * (Number(params.fluteWidth) || 1.15) / 100;
  const ideal = Math.max(params.fluteMinPx || 9, Math.min(params.fluteMaxPx || 30, v));
  // Nudged so that whole reeds fill each half of the screen.
  const half = w / 2;
  return half / Math.max(1, Math.round(half / ideal));
}

const PYR_GLSL = /* glsl */ `
// --- Blur pyramid (BlurPyramidPass): the image at four steps of blur, each about twice the last (≈3, 7, 14,
// 28 px). A blur of any strength is the two steps either side of it, blended — a real blur at every amount,
// rather than a sharp image with a blurred one laid over it.
uniform sampler2D tBlur1;
uniform sampler2D tBlur2;
uniform sampler2D tBlur3;
uniform sampler2D tBlur4;
#if __VERSION__ >= 300
  #define PYR_TEX(s, p) textureLod(s, p, 0.0)
#else
  #define PYR_TEX(s, p) texture2D(s, p)
#endif
// level: 0 = sharp (the colour given), 1..4 = the pyramid's steps.
vec3 pyramid(vec3 sharp, vec2 p, float level) {
  level = clamp(level, 0.0, 4.0);
  p = clamp(p, vec2(0.0), vec2(1.0));
  vec3 b1 = PYR_TEX(tBlur1, p).rgb;
  if (level < 1.0) return mix(sharp, b1, level);
  vec3 b2 = PYR_TEX(tBlur2, p).rgb;
  if (level < 2.0) return mix(b1, b2, level - 1.0);
  vec3 b3 = PYR_TEX(tBlur3, p).rgb;
  if (level < 3.0) return mix(b2, b3, level - 2.0);
  return mix(b3, PYR_TEX(tBlur4, p).rgb, level - 3.0);
}
`;

// The pebble texture (the glass's frosted grain): PEBBLE_CELLS grain cells across, PEBBLE_TEXELS texels per cell,
// slopes stored in ±PEBBLE_RANGE.
const PEBBLE_CELLS = 64, PEBBLE_TEXELS = 4, PEBBLE_RANGE = 1.0; // the slopes stay within ±0.9
let _pebbleTexture = null;
function pebbleTexture() {
  if (_pebbleTexture) return _pebbleTexture;
  const hash = (x, y) => {
    let a = (x * 0.1031) % 1, b = (y * 0.1031) % 1, c = (x * 0.1031) % 1;
    a = a < 0 ? a + 1 : a; b = b < 0 ? b + 1 : b; c = c < 0 ? c + 1 : c;
    const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    a += d; b += d; c += d;
    const v = ((a + b) * c) % 1;
    return v < 0 ? v + 1 : v;
  };
  // Value noise whose lattice wraps every `period` cells, so the texture tiles.
  const vnoise = (x, y, period) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const m = (n) => ((n % period) + period) % period;
    const h = (i, j) => hash(m(ix + i), m(iy + j));
    const a = h(0, 0) + (h(1, 0) - h(0, 0)) * ux, b = h(0, 1) + (h(1, 1) - h(0, 1)) * ux;
    return a + (b - a) * uy;
  };
  const e = 0.3;
  const grad = (x, y, period) => [
    (vnoise(x + e, y, period) - vnoise(x - e, y, period)) / (2 * e),
    (vnoise(x, y + e, period) - vnoise(x, y - e, period)) / (2 * e),
  ];
  const n = PEBBLE_CELLS * PEBBLE_TEXELS;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / PEBBLE_TEXELS, y = (j + 0.5) / PEBBLE_TEXELS;
    const g = grad(x, y, PEBBLE_CELLS);
    const g2 = grad(x * 2 + 17, y * 2 + 17, PEBBLE_CELLS * 2); // the finer octave, twice the frequency
    const k = (i + j * n) * 4;
    for (let c = 0; c < 2; c++) {
      const v = (g[c] + 0.5 * g2[c]) * 0.55;
      data[k + c] = Math.round(Math.max(0, Math.min(1, v / PEBBLE_RANGE * 0.5 + 0.5)) * 255);
    }
    data[k + 2] = 0; data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (_pebbleTexture = t);
}

const reededFrag = /* glsl */ `
uniform vec2 resolution;
uniform sampler2D tDepth;
uniform float cameraNear;
uniform float cameraFar;
uniform float depthD0;
uniform float depthD1;
uniform float depthMaskDebug;
uniform float gradientStop1Distance;
uniform float gradientStop2Distance;
uniform float scrollProgress;
uniform float scrollRefractionMultiplier;
uniform float splitScreenMode;
uniform float splitScreenBoundary;
uniform float rightSideProgress;
uniform float matteStrength;
uniform float matteBackground;
uniform float bgDepthStart;
uniform float bgDepthEnd;
uniform float fluteWidthPx;
uniform float lens;
uniform float soft;
uniform float shade;
uniform float spec;
uniform float valley;
uniform float groove;
uniform float frost;
uniform float pebblePx;
uniform float uCalm; // the scene stepped back behind copy (see CALM below)
uniform float uWhole; // 1 on phones: the pane comes in over both halves of the screen together, no split
uniform float uFluteScale; // reed width × this (it breathes with the page: main.js, FLUTE_SCALES)
// Where the pane stands once it has come in (scroll): 0 in front of everything, so it covers the face too (screens
// 3 and Work); 1 at the landing and contact screens' depth, behind the face, so the face stays clear ("what I
// craft" onward, side by side: main.js). Changed only under Work's veil, so the pane never passes through the face.
uniform float uPaneBehind;
// Section 2's sun: its middle and radius (screen heights, x from the middle of the screen, y from the bottom), and how much
// of it counts (0: not on screen, or held off by the switch). uSunAll: its light everywhere (the switch). Worked out once
// a frame in setGlassSun: iridescence.js's own iridCover, with all it allows for, cost a fifth of this pass.
uniform vec4 uSun;
uniform float uSunAll;
${REED_RELIEF_GLSL}
${PYR_GLSL}

// Explicit level: these lookups run in loops and branches, where implicit derivatives aren't reliable.
// (WebGL1 has no textureLod without an extension; there the plain lookup is used.)
#if __VERSION__ >= 300
  #define GLASS_TEX(s, p) textureLod(s, p, 0.0)
#else
  #define GLASS_TEX(s, p) texture2D(s, p)
#endif

// --- Depth (three's RGBADepthPacking) ---
float orthographicDepthToViewZ(const in float linearClipZ, const in float near, const in float far) {
  return linearClipZ * (near - far) - near;
}
float unpackRGBAToDepth(const in vec4 v) {
  const vec4 bitShift = vec4(1.0 / (256.0 * 256.0 * 256.0), 1.0 / (256.0 * 256.0), 1.0 / 256.0, 1.0);
  return dot(v, bitShift);
}
float depthAt(vec2 p) {
  float pk = unpackRGBAToDepth(GLASS_TEX(tDepth, clamp(p, vec2(0.0), vec2(1.0))));
  return -orthographicDepthToViewZ(pk, cameraNear, cameraFar);
}
// How much of what's at p is in front of the pane (1) rather than behind it (0). A reed can only show what is
// behind the pane; without this, things in front of it (the face) leak into the reeds beside them as stripes.
// pane: the depths it stands between.
float frontAt(vec2 p, vec2 pane) { return 1.0 - smoothstep(pane.x, pane.y, depthAt(p)); }
// ... or of anything within r of it (two looks, at opposite corners): the picture's edges are smoothed over a pixel, the
// depth's are not, so beside a strand of hair a bit of its outline came away into the reeds as a trail of specks.
float frontNear(vec2 p, vec2 r, vec2 pane) { return max(frontAt(p + r, pane), frontAt(p - r, pane)); }

// Past the screen's edge there is no picture: it is folded back in, so the outermost reeds bend like the others.
vec2 onScreen(vec2 p) { return 1.0 - abs(1.0 - abs(p)); }
vec3 tap(vec2 p) { return GLASS_TEX(inputBuffer, p).rgb; }

// How far to the side a point looks, for s in -1..1 across its reed, as a share of what its edge does: nearly linear,
// bending a little harder toward the edges, where the cylinder's surface turns away. (It has to stay tame a little past
// ±1 too: in the valley the next reed is asked for what it would show there.)
float bend(float s) { return s * (1.0 + 0.4 * s * s) / 1.4; }
// ... and how fast that changes: how much of the picture is squeezed in there.
float squeeze(float s) { return (1.0 + 1.2 * s * s) / 1.4; }
// 0 on the reed, rising to 1 at the bottom of the valley between two reeds.
float valleyAt(float s) { return smoothstep(1.0 - max(valley, 0.001), 1.0, abs(s)); }

// The picture at p through the lens: all that one pixel takes in there (take, px across: the more the lens squeezes, the
// more), so fine detail neither shimmers nor blurs further than it must. Along the reeds it stays sharp, as only a
// cylinder's does. (No dispersion: at a strength that didn't look like a toy it came to half a pixel, and cost more than
// it showed. The spectrum is the hair's alone, iridescence.js.)
vec3 through(vec2 p, float take) {
  vec2 h = vec2(0.265 * take / max(resolution.x, 1.0), 0.0);
  return (tap(p - h) + tap(p + h)) * 0.5;
}

// --- The frosted surface: a fine pebbled grain ---
// Slope of the surface at p (in grain cells): which way it tips the light. Read from a tiling texture made once
// (pebbleTexture below: the same two octaves of value noise), not computed here: per pixel, the noise was 32
// hashes, the costliest part of the glass on integrated GPUs.
uniform sampler2D tPebble;
vec2 pebble(vec2 p) {
  return (GLASS_TEX(tPebble, p / ${PEBBLE_CELLS}.0).rg * 2.0 - 1.0) * ${PEBBLE_RANGE.toFixed(1)};
}

// What a point at s across its reed sees: the picture through the lens (lensPx: how far its edge bends the view; fw the
// reed's width; one: a pixel of the picture), frosted by a (blurred by an amount that follows the frost: five pyramid
// steps at frost 1), or what's here already where that view is in front of the pane.
vec3 reedView(vec2 uv, vec3 here, float s, float lensPx, float fw, float one, vec2 tip, float softPx, float a, vec2 pane, float frontAmt) {
  float off = lensPx * bend(s);
  vec2 seen = onScreen(vec2(uv.x + off / max(resolution.x, 1.0), uv.y) + tip);
  float take = one * lensPx * squeeze(s) * 2.0 / fw + softPx;
  float front = 0.0;
  if (frontAmt > 0.002) {
    front = frontNear(seen, vec2(0.5 * take + max(one, 1.0) + 6.0 * a, max(one, 1.0) + 6.0 * a) / max(resolution, vec2(1.0)), pane) * frontAmt;
    if (front > 0.998) return here;
  }
  // (From the pyramid's first step on, the sharp picture has no part in it.)
  vec3 c = a < 0.2 ? through(seen, take) : vec3(0.0);
  if (a > 0.002) c = pyramid(c, seen, a * 5.0);
  return mix(c, here, front);
}
// ... and what the reed beside it would show there, for the valley between them. It is half of the picture at most, so it is
// looked up in fewer steps: never sharper than the pyramid's first step, and one look at the depth.
vec3 nextView(vec2 uv, vec3 here, float s, float lensPx, vec2 tip, float a, vec2 pane, float frontAmt) {
  vec2 seen = onScreen(vec2(uv.x + lensPx * bend(s) / max(resolution.x, 1.0), uv.y) + tip);
  vec3 c = a < 0.2 ? PYR_TEX(tBlur1, seen).rgb : pyramid(vec3(0.0), seen, a * 5.0);
  return frontAmt > 0.002 ? mix(c, here, frontAt(seen, pane) * frontAmt) : c;
}

// Where the pane stands inside section 2's sun (depth from the camera): behind the hair, in front of the room.
const vec2 SUN_PANE = vec2(245.0, 255.0);

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float dist = abs(uv.x - 0.5);
  float gradientT = clamp((dist - gradientStop1Distance) / max(gradientStop2Distance - gradientStop1Distance, 0.001), 0.0, 1.0);
  float depthMeters = depthAt(uv);
  // Calmed (the scene out of focus behind copy), the pane covers everything alike: where it stopped at the head's
  // sharp outline, that outline showed as hard, stepped edges through the blur.
  // Section 2's sun (its share here, softly from its edge): the pane is further back inside it, so on the way in the
  // hair comes clear of the reeds from the front backward. It is full from 0.11 of a screen inside the edge, further
  // than any reed looks to the side.
  float sunEdge = distance(vec2((uv.x - 0.5) * resolution.x / resolution.y, uv.y), uSun.xy) - uSun.z;
  float held = uSun.w * (1.0 - smoothstep(-0.11, 0.07, sunEdge));
  // Around its edge the reeds are clearer (coming on as the sun grows from nothing).
  float nearSun = uSun.w * min(uSun.z * 3.3, 1.0) * (1.0 - smoothstep(0.05, 0.26, sunEdge));
  float sun = max(held, uSunAll);
  vec2 pane = mix(vec2(depthD0, depthD1), SUN_PANE, sun);
  float depthMask = mix(smoothstep(pane.x, pane.y, depthMeters), 1.0, uCalm);

  if (depthMaskDebug > 0.5) {
    outputColor = vec4(vec3(depthMask), inputColor.a);
    return;
  }

  // How much glass here, and how far the scroll has brought it in front of everything (cover).
  // Phones, behind copy (uWhole × uCalm): the pane is whole, everywhere alike. The landing screen's clear strip
  // down the middle (gradientT) otherwise came back as the glass faded toward the contact form, as a vertical
  // band through the centre of the blurred scene.
  float base = mix(gradientT * depthMask, 1.0, uWhole * uCalm);
  // Reeds are laid out from a valley in the middle of the screen, so the head sits symmetrically in them.
  float fw = max(fluteWidthPx * uFluteScale, 4.0);
  float k = (uv.x - 0.5) * resolution.x / fw;
  float effectT = base;
  float cover = 0.0;
  if (scrollProgress > 0.001) {
    float sm = smoothstep(0.0, 1.0, scrollProgress);
    effectT = mix(base, mix(1.0, depthMask, uPaneBehind), sm);
    cover = sm * (1.0 - uPaneBehind);
    // The split runs along the valley nearest the boundary, so it always falls between two whole reeds.
    float splitK = floor((splitScreenBoundary - 0.5) * resolution.x / fw + 0.5);
    if (splitScreenMode > 0.5 && k >= splitK) {
      // Phones (uWhole): the copy spans the screen, so the right half follows the left; split, it showed as a
      // vertical band right of the middle.
      float rsp = mix(rightSideProgress, 1.0, uWhole);
      effectT = mix(base, effectT, rsp);
      cover *= rsp;
    }
  }
  // (Inside the sun it stays where it is, behind the head, until the sun has left.)
  effectT = mix(effectT, base, held);
  cover *= 1.0 - held;
  if (effectT < 0.002) {
    outputColor = inputColor;
    return;
  }

  float s = fract(k) * 2.0 - 1.0;
  // There, there is nothing to bend, the red is even: the reeds' own shading is all there is to see.
  if (held > 0.999) {
    outputColor = vec4(inputColor.rgb * (1.0 + effectT * reedRelief(s)), inputColor.a);
    return;
  }

  vec2 px = 1.0 / max(resolution, vec2(1.0));
  float one = texelSize.x * resolution.x; // a pixel of the picture, in the reeds' px
  float v01 = valleyAt(s);

  float sp = clamp(scrollProgress, 0.0, 1.0);
  // The scroll strengthens the lens only a little: where the glass covers the face the copy sits on it.
  float boost = 1.0 + (scrollRefractionMultiplier - 1.0) * 0.22 * sp;
  float lensPx = lens * fw * 0.5 * effectT * boost;
  float softPx = soft * effectT * (1.0 + 1.4 * sp * sp);

  // Frost here: the scroll's amount, a little more away from the middle of the screen (progressive), half of it by
  // the sun's edge, and none further inside, where the red is even.
  float a = clamp(frost * effectT * mix(0.72, 1.0, smoothstep(0.08, 0.45, dist)), 0.0, 1.0) * (1.0 - 0.5 * nearSun) * (1.0 - smoothstep(0.6, 1.0, held));
  // The pebbled surface tips what each point sees by a pixel or two, as the frost deepens.
  vec2 slope = a > 0.002 ? pebble(uv * resolution / max(pebblePx, 1.0)) : vec2(0.0);
  vec2 tip = slope * (0.5 * effectT + 1.5 * a) * px;
  // What this reed looks at may be in front of the pane: then show what's behind the pane here instead.
  // Not while the scene is calmed behind copy: the picture is out of focus then, and switching between the two
  // views along the head's sharp outline drew hard, stepped edges through the blur.
  float frontAmt = (1.0 - cover) * (1.0 - uCalm);

  vec3 col = reedView(uv, inputColor.rgb, s, lensPx, fw, one, tip, softPx, a, pane, frontAmt);
  // In the valley the next reed's view comes in: half and half at the bottom, so there's no edge between them.
  float melt = 0.5 * v01 * (1.0 - nearSun);
  if (melt > 0.004) {
    col = mix(col, nextView(uv, inputColor.rgb, s > 0.0 ? s - 2.0 : s + 2.0, lensPx, tip, a, pane, frontAmt), melt);
  }

  // Less of the glass's own shading over the empty background.
  // Calmed, the lighter shading everywhere: quieter reeds behind copy, and no outline of the head in their shading.
  float bgMask = mix(smoothstep(bgDepthStart, bgDepthEnd, depthMeters), 1.0, uCalm);
  float matte = matteStrength * mix(1.0, matteBackground, bgMask);

  // Shading: lit from the left, the reed's right side turns a little darker, easing back to even in the valley (where the
  // surface is flat again), which holds a soft shadow. Inside the sun, what the room's own reeds have (iridescence.js),
  // which take over once the sun is everywhere.
  float shadeMul = mix(1.0 - 0.3 * shade, 1.0 + 0.05 * shade, smoothstep(0.0, 1.0, 0.5 - 0.5 * s * (1.0 - v01))) * (1.0 - groove * v01);
  col *= mix(mix(1.0, shadeMul, effectT * matte), 1.0 + effectT * reedRelief(s), sun * (1.0 - cover));

  // Sheen on the lit side of each reed, and glints off the frost's pebbled grain: both read on bright content and fade on
  // dark (so the background never turns grey).
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float sheen = (s + 0.5) / 0.22;
  float specAmt = clamp(spec * effectT * matte * (1.0 - sun) * exp(-sheen * sheen) * (0.03 + 0.65 * lum), 0.0, 1.0);
  col = 1.0 - (1.0 - col) * (1.0 - specAmt);
  if (a > 0.002) {
    vec3 n = normalize(vec3(slope * 0.9, 1.0));
    float glint = pow(max(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0), 36.0);
    col += glint * a * matte * (0.01 + 0.3 * lum);
  }

  outputColor = vec4(col, inputColor.a);
}
`;

/**
 * A pyramid of blurred copies of the picture so far, made each frame: each step is the one before, halved in
 * size and blurred by a Kawase kernel measured in its own pixels, so the blur roughly doubles per step (≈3, 7,
 * 14 and 28 px at full size). The frost and the bottom blur read it; it changes nothing in the chain itself.
 */
export class BlurPyramidPass extends Pass {
  constructor(steps = 4) {
    super('BlurPyramidPass');
    this.needsSwap = false;
    const opts = { depthBuffer: false, stencilBuffer: false };
    this.steps = Array.from({ length: steps }, (_, i) => {
      const target = new THREE.WebGLRenderTarget(1, 1, opts);
      target.texture.name = `Blur.Pyramid.${i + 1}`;
      return { blur: new KawaseBlurPass({ kernelSize: KernelSize.MEDIUM, resolutionScale: 0.5 }), target };
    });
  }
  get textures() { return this.steps.map((s) => s.target.texture); }
  render(renderer, inputBuffer) {
    let src = inputBuffer;
    for (const s of this.steps) {
      s.blur.render(renderer, src, s.target);
      src = s.target;
    }
  }
  setSize(width, height) {
    let w = width, h = height;
    for (const s of this.steps) {
      s.blur.setSize(w, h);
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
      s.target.setSize(w, h);
    }
  }
  initialize(renderer, alpha, frameBufferType) {
    for (const s of this.steps) {
      s.blur.initialize(renderer, alpha, frameBufferType);
      if (frameBufferType !== undefined) s.target.texture.type = frameBufferType;
    }
  }
  dispose() {
    for (const s of this.steps) { s.blur.dispose(); s.target.dispose(); }
    super.dispose();
  }
}

const pyramidUniforms = () => [1, 2, 3, 4].map((i) => [`tBlur${i}`, new THREE.Uniform(null)]);
function linkPyramid(effect, pyramid) {
  pyramid.textures.forEach((t, i) => { effect.uniforms.get(`tBlur${i + 1}`).value = t; });
}

export function createReededPass(camera){
  const p = reededParams;
  const effect = new Effect('FlutedGlassEffect', reededFrag, {
    uniforms: new Map([
      ['resolution', new THREE.Uniform(new THREE.Vector2(1, 1))],
      ['tDepth', new THREE.Uniform(null)],
      ['cameraNear', new THREE.Uniform(0.1)],
      ['cameraFar', new THREE.Uniform(1000.0)],
      ['depthD0', new THREE.Uniform(p.depthD0)],
      ['depthD1', new THREE.Uniform(p.depthD1)],
      ['depthMaskDebug', new THREE.Uniform(p.depthMaskDebug ? 1.0 : 0.0)],
      ['gradientStop1Distance', new THREE.Uniform(p.gradientStop1Distance)],
      ['gradientStop2Distance', new THREE.Uniform(p.gradientStop2Distance)],
      ['scrollProgress', new THREE.Uniform(0.0)],
      ['scrollRefractionMultiplier', new THREE.Uniform(3.0)],
      ['splitScreenMode', new THREE.Uniform(p.splitScreenMode ? 1.0 : 0.0)],
      ['splitScreenBoundary', new THREE.Uniform(p.splitScreenBoundary)],
      ['rightSideProgress', new THREE.Uniform(0.0)],
      ['matteStrength', new THREE.Uniform(p.matteStrength)],
      ['matteBackground', new THREE.Uniform(p.matteBackground)],
      ['bgDepthStart', new THREE.Uniform(p.bgDepthStart)],
      ['bgDepthEnd', new THREE.Uniform(p.bgDepthEnd)],
      ['fluteWidthPx', new THREE.Uniform(16.0)],
      ['lens', new THREE.Uniform(p.lens)],
      ['soft', new THREE.Uniform(p.soft)],
      ['shade', new THREE.Uniform(p.shade)],
      ['spec', new THREE.Uniform(p.spec)],
      ['valley', new THREE.Uniform(p.valley)],
      ['groove', new THREE.Uniform(p.groove)],
      ['frost', new THREE.Uniform(p.frost)],
      ['pebblePx', new THREE.Uniform(p.pebblePx)],
      ['tPebble', new THREE.Uniform(pebbleTexture())],
      ['uCalm', new THREE.Uniform(0)],
      ['uWhole', new THREE.Uniform(0)],
      ['uFluteScale', new THREE.Uniform(1)],
      ['uPaneBehind', new THREE.Uniform(0)],
      ['uSun', new THREE.Uniform(new THREE.Vector4(0, 0, 0, 0))],
      ['uSunAll', new THREE.Uniform(0)],
      ...pyramidUniforms(),
    ])
  });
  const pass = new EffectPass(camera, effect);
  return { effect, pass };
}

/** The blur pyramid for the frost (and the bottom blur); add it to the composer before both. */
export function createBlurPyramidPass(effect){
  const pass = new BlurPyramidPass();
  if (effect) linkPyramid(effect, pass);
  return pass;
}

export function setReededResolution(effect, w, h){
  if (!effect) return;
  const u = effect.uniforms.get('resolution');
  if (u) u.value.set(w, h);
  updateReeded(effect, null);
}

export function tickReededTime(effect, dt){}

// The scene's mode takes some of the glass's own shading away (light mode: it reads as stripes on a pale room). Kept
// here, so that a change of resolution, which applies the params again, doesn't put it back.
const _shading = { matte: 1, spec: 1 };
export function setGlassShading(effect, matte, spec){
  _shading.matte = matte; _shading.spec = spec;
  if (!effect) return;
  effect.uniforms.get('matteStrength').value = reededParams.matteStrength * matte; // (these two alone: the intro animates others)
  effect.uniforms.get('spec').value = reededParams.spec * spec;
}

/** Applies reededParams (and any overrides in `partial`, which are kept) to the glass. */
export function updateReeded(effect, pass, partial){
  if (partial) Object.assign(reededParams, partial);
  const p = reededParams;
  if (effect) {
    const U = effect.uniforms;
    const w = U.get('resolution').value.x;
    U.get('depthD0').value = p.depthD0;
    U.get('depthD1').value = p.depthD1;
    U.get('depthMaskDebug').value = p.depthMaskDebug ? 1.0 : 0.0;
    U.get('gradientStop1Distance').value = p.gradientStop1Distance;
    U.get('gradientStop2Distance').value = p.gradientStop2Distance;
    // (Not the split: the scroll sets it, setReededSplitScreenMode. Set here too, at every change of resolution, it
    // put the glass over the whole face for a frame on About.)
    U.get('matteStrength').value = p.matteStrength * _shading.matte;
    U.get('matteBackground').value = p.matteBackground;
    U.get('bgDepthStart').value = p.bgDepthStart;
    U.get('bgDepthEnd').value = p.bgDepthEnd;
    U.get('fluteWidthPx').value = computeFluteWidthPx(p, w);
    U.get('lens').value = p.lens;
    U.get('soft').value = p.soft;
    U.get('shade').value = p.shade;
    U.get('spec').value = p.spec * _shading.spec;
    U.get('valley').value = p.valley;
    U.get('groove').value = p.groove;
    U.get('pebblePx').value = p.pebblePx;
  }
  if (pass) pass.enabled = !!p.enabled;
}

/** Frost, 0..1 (main.js sets it from the scroll each frame). */
export function setGlassFrost(effect, amount){
  reededParams.frost = amount;
  const u = effect?.uniforms.get('frost');
  if (u) u.value = amount;
}

// Helper to update depth texture and camera planes per frame
export function setReededDepth(effect, depthTexture, near, far){
  if (!effect) return;
  const U = effect.uniforms;
  U.get('tDepth').value = depthTexture || null;
  U.get('cameraNear').value = near;
  U.get('cameraFar').value = far;
}

// Helper to update scroll-based effect coverage
export function setReededScrollProgress(effect, scrollProgress){
  if (!effect) return;
  effect.uniforms.get('scrollProgress').value = Math.max(0, Math.min(1, scrollProgress || 0));
}

// Helper to configure scroll refraction multiplier
export function setReededScrollRefractionMultiplier(effect, multiplier){
  if (!effect) return;
  effect.uniforms.get('scrollRefractionMultiplier').value = Math.max(1, multiplier || 3.0);
}

// Helper to control split-screen mode
export function setReededSplitScreenMode(effect, enabled, boundary = 0.5, rightSideProgress = 0.0){
  if (!effect) return;
  const U = effect.uniforms;
  U.get('splitScreenMode').value = enabled ? 1.0 : 0.0;
  U.get('splitScreenBoundary').value = Math.max(0, Math.min(1, boundary));
  U.get('rightSideProgress').value = Math.max(0, Math.min(1, rightSideProgress));
}

// ---------------- Procedural Grain (overlay) ----------------
export const grainParams = {
  opacity: 0.06
};

const grainFrag = /* glsl */ `
uniform float opacity;
float random(vec2 uv) {
  return fract(sin(dot(uv.xy ,vec2(12.9898,78.233))) * 43758.5453);
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float g = random(uv);
  vec3 gv = vec3(g);
  vec3 mask = step(gv, vec3(0.5));
  vec3 overlay = mix(
    2.0 * inputColor.rgb * gv,
    1.0 - 2.0 * (1.0 - inputColor.rgb) * (1.0 - gv),
    1.0 - mask
  );
  vec3 color = mix(inputColor.rgb, overlay, opacity);
  outputColor = vec4(color, inputColor.a);
}
`;

export function createGrainPass(camera){
  const effect = new Effect('ProceduralGrainEffect', grainFrag, {
    uniforms: new Map([
      ['opacity', new THREE.Uniform(grainParams.opacity)]
    ])
  });
  const pass = new EffectPass(camera, effect);
  return { effect, pass };
}

export function updateGrain(effect, partial){
  Object.assign(grainParams, partial || {});
  if (effect) effect.uniforms.get('opacity').value = grainParams.opacity;
}

// ---------------- Bottom blur (the scene's lower edge) ----------------
// The bottom of the picture goes progressively out of focus, as if the bust fell out of the depth of field:
// sharp above BOTTOM_BLUR.height (a share of the screen height from the bottom), softening to a deep blur at
// the edge. It runs on the scene before the glass, so the reeds stay crisp over it, and it reads the frost's
// blur pyramid (BlurPyramidPass), so it costs one cheap pass. levels: pyramid steps at the bottom edge.
//
// The same pass steps the scene back behind copy (calm, 0..1, from sceneCalm.js): the whole picture racks out
// of focus (CALM.levels pyramid steps) and its tones settle: the exposure drops a little and the highlights
// (white strands, the eyes) come down hardest, so nothing behind the type is brighter than it, while the
// scene's colour stays. This takes the place of a flat black wash, which only took the scene away.
// The tones settle on phones only (setPhoneLook): the glass's frost reads the pyramid, made before this pass, so
// on desktop the settling showed only where the glass was fading out, as a grey veil.
export const BOTTOM_BLUR = { height: 0.26, levels: 3.2 };
export const CALM = {
  levels: 2.7,     // ≈10px of blur at full calm
  gain: 0.8,       // exposure at full calm
  knee: 1.6,       // highlight compression at full calm (Reinhard on luminance)
  desat: 0.18,     // a little of the colour drained at full calm, so it reads as glow rather than detail
};

const bottomBlurFrag = /* glsl */ `
uniform float uHeight;
uniform float uLevels;
uniform float uCalm;
uniform float uCalmTone;   // how much of the tonal settling applies (phones: a light touch)
uniform float uCalmLevels;
uniform float uCalmGain;
uniform float uCalmKnee;
uniform float uCalmDesat;
${PYR_GLSL}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float t = 1.0 - smoothstep(0.0, uHeight, uv.y); // 0 above the band, 1 at the bottom edge
  float level = pow(t, 1.35) * uLevels;
  // Calm: the whole frame out of focus, on top of the bottom edge's own blur.
  level = max(level, uCalm * uCalmLevels + 0.5 * level * uCalm);
  if (level < 0.001 && uCalm < 0.001) { outputColor = inputColor; return; }
  vec3 c = level < 0.001 ? inputColor.rgb : pyramid(inputColor.rgb, uv, level);
  float tone = uCalm * uCalmTone;
  if (tone > 0.001) {
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float settled = lum * mix(1.0, uCalmGain, tone) / (1.0 + lum * tone * uCalmKnee);
    c *= settled / max(lum, 1e-4);
    c = mix(c, vec3(settled), uCalmDesat * tone);
  }
  outputColor = vec4(c, inputColor.a);
}
`;

/** The bottom blur, reading a BlurPyramidPass that runs before it. */
export function createBottomBlurPass(camera, pyramid){
  const effect = new Effect('BottomBlur', bottomBlurFrag, {
    uniforms: new Map([
      ['uHeight', new THREE.Uniform(BOTTOM_BLUR.height)],
      ['uLevels', new THREE.Uniform(BOTTOM_BLUR.levels)],
      ['uCalm', new THREE.Uniform(0)],
      ['uCalmTone', new THREE.Uniform(1)],
      ['uCalmLevels', new THREE.Uniform(CALM.levels)],
      ['uCalmGain', new THREE.Uniform(CALM.gain)],
      ['uCalmKnee', new THREE.Uniform(CALM.knee)],
      ['uCalmDesat', new THREE.Uniform(CALM.desat)],
      ...pyramidUniforms(),
    ])
  });
  linkPyramid(effect, pyramid);
  return { effect, pass: new EffectPass(camera, effect) };
}

/**
 * The bottom blur alone (no calm), drawn only over its band and blended onto the picture in place, instead of a
 * full-screen pass that copies every pixel to change the bottom quarter. The same result: the band's blur at
 * level ≤ 1 is the sharp picture mixed with the pyramid's first step (alpha = level), and from 1 up it's the
 * pyramid's steps alone. main.js uses it whenever the scene isn't calmed (desktop, most of the time), and the full
 * pass otherwise.
 */
export class BottomBandPass extends Pass {
  constructor(pyramid) {
    super('BottomBandPass');
    this.needsSwap = false;
    const h = BOTTOM_BLUR.height;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, -1 + 2 * h, 0, -1, -1 + 2 * h, 0]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, h, 0, h]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const uniforms = { uHeight: { value: h }, uLevels: { value: BOTTOM_BLUR.levels } };
    pyramid.textures.forEach((t, i) => { uniforms[`tBlur${i + 1}`] = { value: t }; });
    this.uniforms = uniforms;
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uHeight;
        uniform float uLevels;
        varying vec2 vUv;
        ${PYR_GLSL}
        void main() {
          float t = 1.0 - smoothstep(0.0, uHeight, vUv.y);
          float level = pow(t, 1.35) * uLevels;
          if (level < 0.001) discard;
          vec3 c = level < 1.0 ? PYR_TEX(tBlur1, vUv).rgb : pyramid(vec3(0.0), vUv, level);
          gl_FragColor = vec4(c, min(level, 1.0));
        }`,
      depthTest: false, depthWrite: false, transparent: true,
      // Colour blended by the band's alpha; the picture's own alpha kept.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  render(renderer, inputBuffer) {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : inputBuffer);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }
}

/** How strong the bottom blur is, 0..1 (main.js, each frame), in both of its passes. */
export function setBottomBlurLevels(share, effect, band){
  const levels = BOTTOM_BLUR.levels * share;
  const u = effect?.uniforms.get('uLevels');
  if (u) u.value = levels;
  if (band) band.uniforms.uLevels.value = levels;
}

/** Phones: the tonal part of the calm at a share of full (tone), and the glass over the whole width (whole). */
export function setPhoneLook(bottomBlur, glass, { tone, whole }){
  const t = bottomBlur?.uniforms.get('uCalmTone');
  if (t) t.value = tone;
  const w = glass?.uniforms.get('uWhole');
  if (w) w.value = whole;
}

/** The reeds' width × scale (main.js, each frame, from the scroll). */
export function setGlassFluteScale(glass, scale){
  const u = glass?.uniforms.get('uFluteScale');
  if (u) u.value = scale;
}

/** Where the pane stands once it has come in: 0 in front of the face, 1 behind it (main.js, each frame). */
export function setGlassPaneBehind(glass, amount){
  const u = glass?.uniforms.get('uPaneBehind');
  if (u) u.value = amount;
}

/** Section 2's sun as the glass sees it, from what iridescence.js draws it by (main.js, each frame, once that is set). */
export function setGlassSun(glass, onScreen){
  if (!glass) return;
  const { uIridZone: { value: z }, uIridPick: { value: p }, uIridTurn: { value: t }, uDawn: { value: d } } = iridUniforms;
  // What the switch says, over the change under way; none of it once Contact's other mode comes up.
  const k = d.w > 0.5 ? 0 : 1;
  glass.uniforms.get('uSun').value.set(z.x, z.y, z.z, onScreen ? k * (p.y + (p.w - p.y) * t) : 0);
  glass.uniforms.get('uSunAll').value = k * (p.x + (p.z - p.x) * t);
}

/** How far the scene steps back behind copy, 0..1 (main.js, each frame): the bottom blur and the glass. */
export function setSceneCalm(amount, ...effects){
  for (const effect of effects) {
    const u = effect?.uniforms.get('uCalm');
    if (u) u.value = amount;
  }
}
