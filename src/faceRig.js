// Face poses for the head, set in code on the model's own face rig (no Blender actions needed).
//
// The eyes read as a machine's, not a person's, so they move like one:
// - iris: the glowing ring and core inside each socket contract (focus) or dilate, about the eye's centre.
//   irisY squashes them vertically only, like a shutter. Done in the vertex shader, before skinning, so it
//   follows the head.
// - lids: the eyelid bones close toward the middle of the eye from above and below at once. Kept small: past
//   about 0.4 the lids start to fold over the glowing eye mesh.
// - glow: dims the eyes. main.js scales their emissive intensity by it, and below 1 their base colour is scaled
//   too: the scene's spotlights light that colour nearly white, so emissive alone can't take the eyes down.
//
// Console: window.faceParams = { iris, irisY, lids, glow }. Each frame applies whatever is there.
import * as THREE from 'three';

export const faceParams = { iris: 1, irisY: 1, lids: 0, glow: 1 };

const IRIS_MATERIALS = ['Eyeball_ring', 'Eyeball_inner'];
const EYE_MATERIALS = ['Eye outer', ...IRIS_MATERIALS];
export const LIDS_MAX = 0.4;

// Upper lid bone ↔ the lower lid bone under it (the corners, lid.T.* and lid.B.*, stay put).
// GLTFLoader drops the dots from bone names: lid.T.L.001 → lidTL001.
const lidPairs = (s) => [[`lidT${s}001`, `lidB${s}003`], [`lidT${s}002`, `lidB${s}002`], [`lidT${s}003`, `lidB${s}001`]];

function patchIris(mesh, irisScale) {
  // Each eye's centre in the geometry's own (bind pose) space; the two eyes are split at the middle in x.
  const pos = mesh.geometry.attributes.position;
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); if (x < mn) mn = x; if (x > mx) mx = x; }
  const midX = (mn + mx) / 2;
  const sum = [new THREE.Vector3(), new THREE.Vector3()], n = [0, 0];
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getX(i) < midX ? 0 : 1;
    sum[k].x += pos.getX(i); sum[k].y += pos.getY(i); sum[k].z += pos.getZ(i); n[k]++;
  }
  const cL = sum[0].divideScalar(Math.max(1, n[0])), cR = sum[1].divideScalar(Math.max(1, n[1]));

  const mat = mesh.material;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uIrisScale = irisScale;
    shader.uniforms.uIrisCL = { value: cL };
    shader.uniforms.uIrisCR = { value: cR };
    shader.uniforms.uIrisMidX = { value: midX };
    shader.vertexShader = 'uniform vec2 uIrisScale;\nuniform vec3 uIrisCL;\nuniform vec3 uIrisCR;\nuniform float uIrisMidX;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 irisC = position.x < uIrisMidX ? uIrisCL : uIrisCR;
    transformed.xy = irisC.xy + (transformed.xy - irisC.xy) * uIrisScale;
  }`);
  };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|iris';
  mat.needsUpdate = true;
}

export function createFaceRig(model) {
  const irisScale = { value: new THREE.Vector2(1, 1) };
  const irisMeshes = [];
  model.traverse((o) => {
    if (o.isMesh && o.material && IRIS_MATERIALS.includes(o.material.name)) { patchIris(o, irisScale); irisMeshes.push(o); }
  });
  // Eye colours as main.js set them up; the intro animates them itself, so they're only written while glow < 1.
  const eyeColors = [];
  model.traverse((o) => {
    if (o.isMesh && o.material && EYE_MATERIALS.includes(o.material.name)) eyeColors.push({ m: o.material, c0: o.material.color.clone() });
  });
  let lastDim = 1;

  const lids = [];
  for (const s of ['L', 'R']) {
    for (const [u, l] of lidPairs(s)) {
      const U = model.getObjectByName(u), L = model.getObjectByName(l);
      if (!U || !L || U.parent !== L.parent) continue;
      lids.push({ U, L, u0: U.position.clone(), l0: L.position.clone(), mid: U.position.clone().lerp(L.position, 0.5) });
    }
  }

  let lastLids = -1;
  function update() {
    const p = faceParams;
    const dim = Math.max(0, Math.min(1, p.glow));
    if (dim < 1 || lastDim < 1) {
      for (const { m, c0 } of eyeColors) m.color.copy(c0).multiplyScalar(dim);
      lastDim = dim;
    }
    irisScale.value.set(p.iris, p.iris * p.irisY);
    const a = Math.max(0, Math.min(LIDS_MAX, p.lids));
    if (a !== lastLids) {
      lastLids = a;
      for (const { U, L, u0, l0, mid } of lids) {
        U.position.copy(u0).lerp(mid, a);
        L.position.copy(l0).lerp(mid, a);
      }
    }
  }

  return {
    update,
    get glow() { return Math.max(0, faceParams.glow); },
    irisMeshes,
    ok: irisMeshes.length === IRIS_MATERIALS.length && lids.length === 6,
  };
}
