import * as THREE from 'three';

// The scene's shaders, all asked for at once and early.
//
// Three.js builds a material's program the first time it is drawn and waits there for the browser to finish it, one
// program after another: about thirty of them, 250 ms each for the head's, held the loading screen still for two
// seconds on a fast PC. Browsers build them side by side if nobody asks for a result in between. Three asks twice:
// for errors (renderer.debug.checkShaderErrors, off in the live build: main.js) and for the list of uniforms, which
// it reads straight after linking. So `compileAhead` has three make the programs with that list held back, as soon
// as the files are in and while the logo is still drawing itself, and the function it returns fills the lists in.
// Call it before anything is drawn. It leans on three 0.130's insides (pinned in package.json).

const ACTIVE_UNIFORMS = 0x8B86;

/** The materials held by an object of the post-processing chain: a pass, its effects, and their own passes. */
function materialsIn(o, out, seen, depth = 0) {
  if (!o || typeof o !== 'object' || seen.has(o) || depth > 5) return out;
  seen.add(o);
  if (o.isMaterial) { out.add(o); return out; }
  if (o.isObject3D) { if (o.material && o.material.isMaterial) out.add(o.material); return out; }
  if (o.isTexture || o.isWebGLRenderTarget || o instanceof THREE.WebGLRenderer || ArrayBuffer.isView(o) || o instanceof EventTarget) return out;
  for (const v of (o instanceof Map || o instanceof Set) ? o.values() : Object.values(o)) materialsIn(v, out, seen, depth + 1);
  return out;
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {object} composer  the post-processing chain
 * @param {Array<() => void>} looks  each puts other materials on the scene's meshes, to be built too; the last puts
 *   the first ones back
 * @returns {() => void}  to be called before the first frame
 */
export function compileAhead(renderer, scene, camera, composer, looks = []) {
  const gl = renderer.getContext();
  const before = new Set(renderer.info.programs);
  const mats = new Set();
  const compileScene = () => {
    renderer.compile(scene, camera);
    scene.traverse((o) => { for (const m of [].concat(o.material || [])) mats.add(m); });
  };
  const quads = new THREE.Scene(), quad = new THREE.PlaneGeometry(2, 2);
  for (const m of materialsIn(composer.passes, new Set(), new Set())) { quads.add(new THREE.Mesh(quad, m)); mats.add(m); }

  const ask = gl.getProgramParameter;
  gl.getProgramParameter = (p, what) => (what === ACTIVE_UNIFORMS ? 0 : ask.call(gl, p, what));
  try {
    compileScene();
    for (const look of looks) { look(); compileScene(); }
    renderer.compile(quads, camera);
  } catch (e) {
    console.warn('Some shaders were not asked for ahead; they are built as they are drawn', e);
  } finally {
    delete gl.getProgramParameter; // the context's own again
  }
  gl.flush();

  const made = renderer.info.programs.filter((p) => !before.has(p));
  return () => {
    for (const p of made) {
      const held = p.program && p.getUniforms();
      if (!held || held.seq.length) continue;
      const full = new held.constructor(gl, p.program);
      held.seq.push(...full.seq);
      Object.assign(held.map, full.map);
    }
    for (const m of mats) {
      const mp = renderer.properties.get(m);
      if (!mp.currentProgram || !mp.uniforms) continue;
      const u = mp.currentProgram.getUniforms();
      mp.uniformsList = u.constructor.seqWithValue(u.seq, mp.uniforms);
    }
    quad.dispose();
  };
}
