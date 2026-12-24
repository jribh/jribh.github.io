// Brushed metal on the head, the hair and the sweater: desktop only, in dark mode and section 2's red room (phones and
// light mode never draw it). Fine, irregular streaks from one small mipmapped texture, made here. They are grooves: they
// tilt the metal's normal across themselves, so the scene's lights pick them out, and move its colour and roughness a
// little. Which way they run is in the model's brush UVs (TEXCOORD_1, tools/head/brush.py).
import * as THREE from 'three';

// Tune each material on its own line; save and reload, no model rebuild needed. One left out gets no streaks at all.
//   rows       how dense the streaks are (rows of the texture per model unit; the head is about 20 tall). Higher: finer;
//              too high and they blur into a flat sheen, too low and they turn into broad bands.
//   stretch    how much longer than wide the pattern is. Higher: longer streaks, less change along each.
//   depth      how deep the grooves are (model units). Higher: more relief, the highlights and the rim light broken up more.
//   colour     how much the streaks darken and lighten the surface's colour, whether or not a light catches them.
//   roughness  how much the streaks change the sheen (0: none).
// The face and hair are shiny metal, so depth does most of the work; the sweater is matte and dark, so it relies on colour.
export const BRUSH = {
  Face: { rows: 42.4, stretch: 3.84, depth: 0.00608, colour: 0.418, roughness: 0.226 },
  Hair: { rows: 58.3, stretch: 3.84, depth: 0.0057, colour: 1.22, roughness: 0.226 },
  Sweater: { rows: 32.6, stretch: 3.84, depth: 0.0076, colour: 2.78, roughness: 0.226 },
};
// The neck's front plane shows its grooves more than the rest of the face: its streaks, times the face's (depth, colour
// and roughness together). In section 2 the black lacquer mirrors sharp lamps, so there the depth takes less (lacquer).
const NECK = { strength: 3.5, lacquer: 1.6 };
// ... and at that strength the few deepest grooves, and places where two or three deep ones meet, stood out as dark lines
// among the rest. So it has rows of its own, the same ones evened out (evenRows): groove and ridge, how far one goes down
// or comes up before it is held back (softly; lower: more alike); strength, how strong they all are then (the others': 0.45).
const NECK_ROWS = { groove: 0.2, ridge: 0.35, strength: 0.36 };
// How much the ridges between the grooves lighten the surface's colour, as a share of what the grooves darken it.
const RIDGES = 0.5;
// Rows finer than the screen can show flickered between light and dark from pixel to pixel (dots, stripes, stair-steps, worst
// on section 2's lacquer). They are averaged instead, from this width down (pixels): the metal keeps its fine grain and goes
// smooth as a surface turns away. Higher: calmer and softer. Don't put wider streaks in their place: that looked coarse.
const THINNEST = { lit: 1, lacquer: 1.6 }; // dark mode; section 2
// Averaged rows lose contrast; this gives some of it back, for each of the texture's smaller sizes (the second is 2 rows in 1).
const CONTRAST = [1, 1.6, 2, 1.8, 1];
// On the lacquer, grooves too fine to see make the lamps they mirror look softer: by this much of the grooves' tilt.
const LACQUER_BLUR = 0.2;
/** How strong the streaks are, all of them together: main.js holds them back through the dark start of the intro, where
 *  the ridges caught what light there is and stood out, and brings them in with the lights. */
export const brushLevel = { value: 1 };
const BRUSH_UV_UNITS = 80; // model units across the brush UVs' 0-1; must match brush.py's UNITS
const RINGS_FROM = 70, RINGS_AT = 75; // as in brush.py (model units): the UVs from this V up are a cheek's, brushed in rings round (AT, AT).
// glTF counts V from the other end, so here they are the ones below UNITS - FROM
const NECK_FROM = 60; // as brush.py's DEEPER (model units): the UVs from this U up are the neck's front (or a cheek's rings)

/** Rows with nothing in them that stands out: what goes past the limits is taken back, for 6 neighbours together down to
 *  each on its own (a row is about a pixel wide, so a dark line is often a few of them side by side). */
function evenRows(rows, { groove, ridge, strength }) {
  const N = rows.length, out = Float32Array.from(rows);
  for (let pass = 0; pass < 4; pass++) {
    for (const wide of [6, 5, 4, 3, 2, 1]) {
      const over = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        let mean = 0;
        for (let k = 0; k < wide; k++) mean += out[(i + k) % N] / wide;
        const most = (mean < 0 ? groove : ridge) / wide;
        over[i] = mean - mean / Math.sqrt(1 + (mean / most) ** 2);
      }
      for (let i = 0; i < N; i++) for (let k = 0; k < wide; k++) out[(i + k) % N] -= over[i] / wide;
    }
  }
  const m = out.reduce((a, x) => a + x, 0) / N, sd = Math.sqrt(out.reduce((a, x) => a + (x - m) ** 2, 0) / N);
  return out.map((x) => Math.max(-1, Math.min(1, strength * (x - m) / sd)));
}

let seed = 0x9e3779b9;
const rand = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let _texture = null;
/** The streaks: 256 rows, each a random level, high-passed (below) and spread to a fixed contrast; along a row the level
 *  wavers a little (so a streak isn't one even line). R is the level, G its slope across the rows (for the normal);
 *  B and A are the same for the neck's front (NECK_ROWS). Tiles both ways. */
function brushTexture() {
  if (_texture) return _texture;
  const N = 256;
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
  const E = evenRows(A, NECK_ROWS);
  let rows = new Float32Array(N * N * 4);
  for (let v = 0; v < N; v++) {
    const k = 1 + (v % 3), ph = rand() * Math.PI * 2;
    const slopeOf = (r) => (r[(v + 1) % N] - r[(v + N - 1) % N]) / 2;
    const slope = slopeOf(A), slopeE = slopeOf(E);
    for (let u = 0; u < N; u++) {
      const w = 0.85 + 0.15 * Math.sin((u / N) * Math.PI * 2 * k + ph);
      rows.set([A[v] * w, slope * w, E[v] * w, slopeE * w], (v * N + u) * 4);
    }
  }
  const bytes = (x, strong) => Uint8Array.from(x, (y) => Math.max(0, Math.min(255, Math.round(127.5 + 127 * strong * y))));
  const sizes = [];
  for (let level = 0, n = N; ; level++, n /= 2) {
    sizes.push({ data: bytes(rows, CONTRAST[level] || 0), width: n, height: n });
    if (n === 1) break;
    rows = halfSize(rows, n);
  }
  const t = new THREE.DataTexture(sizes[0].data, N, N, THREE.RGBAFormat);
  t.mipmaps = sizes;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (_texture = t);
}

/** The texture (n x n) at half its size. Across the rows four make one (1 3 3 1): two by two, as the browser's own smaller
 *  sizes are made, left enough of the finest rows to show as a checkered pattern on the lacquer. */
function halfSize(from, n) {
  const h = n / 2, to = new Float32Array(h * h * 4);
  for (let v = 0; v < h; v++) for (let j = 0; j < 4; j++) {
    const row = ((2 * v + j - 1 + n) % n) * n, share = (j === 1 || j === 2 ? 3 : 1) / 16;
    for (let u = 0; u < h; u++) for (let c = 0; c < 4; c++) {
      to[(v * h + u) * 4 + c] += share * (from[(row + 2 * u) * 4 + c] + from[(row + 2 * u + 1) * 4 + c]);
    }
  }
  return to;
}

/** Its uniforms, for a material whose painted map is map (gltfpack quantized the brush UVs with that map's transform). */
export function brushUniforms(map) {
  map.updateMatrix();
  return { uBrushLevel: brushLevel, brushMap: { value: brushTexture() }, uBrushUvTransform: { value: map.matrix.clone() } };
}

export const BRUSH_VERTEX_PARS = /* glsl */`
  uniform mat3 uBrushUvTransform;
  varying vec2 vBrush;
  #if !defined( USE_LIGHTMAP ) && !defined( USE_AOMAP )
  attribute vec2 uv2;
  #endif
`;
export const BRUSH_VERTEX_MAIN = /* glsl */`
  vBrush = (uBrushUvTransform * vec3(uv2, 1.0)).xy * ${BRUSH_UV_UNITS.toFixed(1)};
`;

/** The fragment side. brushRead(): the streak here, x its level and y its slope (-0.5..0.5). brushTilt(): the normal n
 *  tilted by it, as three's bump map does (pos: view space); call it after brushRead(). brushTiltLacquer(): the same, for
 *  section 2's lacquer; brushUnseen(): how much softer its lamps look here, for grooves finer than a pixel. */
export const brushGLSL = (b) => /* glsl */`
  uniform sampler2D brushMap;
  uniform float uBrushLevel;
  varying vec2 vBrush; // model units: along the streaks, across them
  float brushRow; // across the streaks, in repeats of the texture
  vec2 brushAcross; // ... and how that changes from pixel to pixel
  bool brushNeck = false; // on the neck's front
  vec2 brushRead(float thinnest) {
    vec2 at = vBrush;
    if (at.y < ${(BRUSH_UV_UNITS - RINGS_FROM).toFixed(1)}) at = vec2(0.0, length(at - vec2(${RINGS_AT.toFixed(1)}, ${(BRUSH_UV_UNITS - RINGS_AT).toFixed(1)}))); // the cheeks' rings
    else brushNeck = at.x > ${NECK_FROM.toFixed(1)};
    brushRow = at.y * ${(b.rows / 256).toFixed(6)};
    brushAcross = vec2(dFdx(brushRow), dFdy(brushRow));
    vec2 uv = vec2(at.x * ${(b.rows / 256 / b.stretch).toFixed(6)}, brushRow);
    #if __VERSION__ >= 300
    vec4 rows = textureLod(brushMap, uv, 0.5 * log2(max(dot(brushAcross, brushAcross), 1e-12)) + 8.0 + log2(thinnest)) - 0.5;
    #else
    vec4 rows = texture2D(brushMap, uv, log2(thinnest)) - 0.5;
    #endif
    return uBrushLevel * (brushNeck ? rows.ba * ${NECK.strength.toFixed(3)} : rows.rg);
  }
  vec3 brushTilt(vec3 n, vec2 streak, vec3 pos) {
    // the groove's height change per screen pixel: depth x slope per row (2 streak.y) x rows per pixel
    vec2 dH = ${(b.depth * 512).toFixed(5)} * streak.y * brushAcross;
    vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
  }
  vec2 brushReadLacquer() { return brushRead(${THINNEST.lacquer.toFixed(3)}); }
  float brushUnseen() { return ${(LACQUER_BLUR * b.depth * b.rows).toFixed(4)} * smoothstep(0.4, 1.4, 256.0 * length(brushAcross)); }
  vec3 brushTiltLacquer(vec3 n, vec2 streak, vec3 pos) {
    return brushTilt(n, brushNeck ? streak * ${(NECK.lacquer / NECK.strength).toFixed(3)} : streak, pos);
  }
`;

/** Puts the streaks into a lit (standard) material's fragment shader; deeper: GLSL, how many times deeper they are here (it may read brushRow). */
export function brushLighting(b, frag, deeper = '') {
  const at = '#include <lights_physical_fragment>';
  if (!frag.includes(at)) throw new Error('brushedMetal: not in the shader: ' + at);
  return brushGLSL(b) + frag.replace(at, `
    vec2 brS = brushRead(${THINNEST.lit.toFixed(3)});${deeper && `
    brS *= ${deeper};`}
    diffuseColor.rgb *= max(1.0 + ${b.colour.toFixed(3)} * brS.x * (brS.x > 0.0 ? ${RIDGES.toFixed(2)} : 1.0), 0.0); // (the sweater's deepest grooves would go below black)
    roughnessFactor = clamp(roughnessFactor * (1.0 + ${b.roughness.toFixed(3)} * brS.x), 0.04, 1.0);
    normal = brushTilt(normal, brS, -vViewPosition);
    ` + at);
}
