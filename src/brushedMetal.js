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
  Face: { rows: 40, stretch: 4, depth: 0.0064, colour: 0.24, roughness: 0.2 },
  Hair: { rows: 50, stretch: 4, depth: 0.006, colour: 0.7, roughness: 0.2 },
  Sweater: { rows: 24, stretch: 4, depth: 0.008, colour: 1.6, roughness: 0.2 },
};
// The neck's front plane shows its grooves more than the rest of the face: its streaks, times the face's (depth, colour
// and roughness together). In section 2 the black lacquer mirrors sharp lamps, so there the depth takes less (lacquer).
const NECK = { strength: 3.5, lacquer: 1.6 };
// How much the ridges between the grooves lighten the surface's colour, as a share of what the grooves darken it.
const RIDGES = 0.5;
/** How strong the streaks are, all of them together: main.js holds them back through the dark start of the intro, where
 *  the ridges caught what light there is and stood out, and brings them in with the lights. */
export const brushLevel = { value: 1 };
const BRUSH_UV_UNITS = 80; // model units across the brush UVs' 0-1; must match brush.py's UNITS
const RINGS_FROM = 70, RINGS_AT = 75; // as in brush.py (model units): the UVs from this V up are a cheek's, brushed in rings round (AT, AT).
// glTF counts V from the other end, so here they are the ones below UNITS - FROM
const NECK_FROM = 60; // as brush.py's DEEPER (model units): the UVs from this U up are the neck's front (or a cheek's rings)

let _texture = null;
/** The streaks: 256 rows, each a random level, high-passed (below) and spread to a fixed contrast; along a row the level
 *  wavers a little (so a streak isn't one even line). R is the level, G its slope across the rows (for the normal).
 *  Tiles both ways. */
function brushTexture(anisotropy) {
  if (_texture) return _texture;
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
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return (_texture = t);
}

/** Its uniforms, for a material whose painted map is map (gltfpack quantized the brush UVs with that map's transform). */
export function brushUniforms(map, anisotropy) {
  map.updateMatrix();
  return { uBrushLevel: brushLevel, brushMap: { value: brushTexture(anisotropy) }, uBrushUvTransform: { value: map.matrix.clone() } };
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
 *  section 2's lacquer. */
export const brushGLSL = (b) => /* glsl */`
  uniform sampler2D brushMap;
  uniform float uBrushLevel;
  varying vec2 vBrush; // model units: along the streaks, across them
  float brushRow; // across the streaks, in repeats of the texture
  bool brushNeck = false; // on the neck's front
  vec2 brushRead() {
    vec2 at = vBrush;
    if (at.y < ${(BRUSH_UV_UNITS - RINGS_FROM).toFixed(1)}) at = vec2(0.0, length(at - vec2(${RINGS_AT.toFixed(1)}, ${(BRUSH_UV_UNITS - RINGS_AT).toFixed(1)}))); // the cheeks' rings
    else brushNeck = at.x > ${NECK_FROM.toFixed(1)};
    brushRow = at.y * ${(b.rows / 256).toFixed(6)};
    return (texture2D(brushMap, vec2(at.x * ${(b.rows / 256 / b.stretch).toFixed(6)}, brushRow)).rg - 0.5) * uBrushLevel * (brushNeck ? ${NECK.strength.toFixed(3)} : 1.0);
  }
  vec3 brushTilt(vec3 n, vec2 streak, vec3 pos) {
    // the groove's height change per screen pixel: depth x slope per row (2 streak.y) x rows per pixel
    vec2 dH = ${(b.depth * 512).toFixed(5)} * streak.y * vec2(dFdx(brushRow), dFdy(brushRow));
    vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
  }
  vec3 brushTiltLacquer(vec3 n, vec2 streak, vec3 pos) {
    return brushTilt(n, brushNeck ? streak * ${(NECK.lacquer / NECK.strength).toFixed(3)} : streak, pos);
  }
`;

/** Puts the streaks into a lit (standard) material's fragment shader; deeper: GLSL, how many times deeper they are here (it may read brushRow). */
export function brushLighting(b, frag, deeper = '') {
  const at = '#include <lights_physical_fragment>';
  if (!frag.includes(at)) throw new Error('brushedMetal: not in the shader: ' + at);
  return brushGLSL(b) + frag.replace(at, `
    vec2 brS = brushRead();${deeper && `
    brS *= ${deeper};`}
    diffuseColor.rgb *= 1.0 + ${b.colour.toFixed(3)} * brS.x * (brS.x > 0.0 ? ${RIDGES.toFixed(2)} : 1.0);
    roughnessFactor = clamp(roughnessFactor * (1.0 + ${b.roughness.toFixed(3)} * brS.x), 0.04, 1.0);
    normal = brushTilt(normal, brS, -vViewPosition);
    ` + at);
}
