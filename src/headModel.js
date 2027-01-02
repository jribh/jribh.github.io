// The head as it looks in the scene's own light: its materials, its eyes and the lights round it. The live scene (main.js) and the phones' live head
// (phone/liveHead.js) both use it, and the phones' film is shot with it, so the three look the same.
import * as THREE from 'three';
import { IRID, iridUniforms, IRID_COVER_GLSL, IRID_LIGHT_GLSL, IRID_STUDIO_GLSL, IRID_EYE, IRID_EYE_VERTEX_PARS, IRID_EYE_VERTEX_MAIN, IRID_EYE_GLSL, iridSurfaceGLSL, IRID_LAG, IRID_VERTEX_PARS, IRID_VERTEX_MAIN, restUniforms } from './iridescence.js';
import { filletOf, takeFillet, filletLighting, FILLET_VERTEX_PARS, FILLET_VERTEX_MAIN } from './edgeFillet.js';
import { BRUSH, BRUSH_VERTEX_PARS, BRUSH_VERTEX_MAIN, brushLighting, brushUniforms } from './brushedMetal.js';

export const CHIN_BREATH_RAD = THREE.MathUtils.degToRad(1.5); // the head's rise through a usual breath
export const SHOULDER_BREATH = 0.44;                          // the shoulders' (the bones' units)
/** What grades the picture of it (postprocessing's effects). */
export const GRADE = { hue: 0.09, saturation: -0.25, brightness: -0.07, contrast: 0.07 }; // (warmer, calmer, a subtle punch)
export const BLOOM = { intensity: 2.2, radius: 0.8, luminanceThreshold: 0.02, luminanceSmoothing: 0.03 }; // (the eyes': wide, and early)

// The head's materials share these (patchHeadMaterial). uTheme: how far a baked theme (light mode) has replaced the dark, lit head:
// its maps, by material, are the head as Blender baked it in that theme's room, shown as they are. Once the change
// is complete the head draws with plain unlit materials of those maps instead (headThemeMeshes), which cost less
// than the lit ones. eyeTheme: the theme's eye colour (its Blender material's).
export const headLook = {
  uBody: { value: 0.75 }, // the sweater's lit-face level (SWEATER_BODY_LEVEL, raised in section 2's wash)
  uTheme: { value: 0 },
  uBaked: { value: 1 }, // how far the head follows it: its maps can come after the light (sceneTheme.js, head)
  maps: { Face: { value: null }, Hair: { value: null }, Sweater: { value: null }, Eyes: { value: null } },
  eyeTheme: { value: new THREE.Color(0xF6F0E6) },
};

export const blackMaterial = new THREE.MeshBasicMaterial({
  color: 0x000000,
  side: THREE.DoubleSide,
  toneMapped: false,
  fog: false
});

/** The lights round the head, in a scene. */
export function createHeadLights(scene) {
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

  return { hemLight, underfacePointLight, redUnderHairSpot, redFrontRightSpot, redUpperRightSpot, redLeftSpot, topCoolBlueSpot, topGrayLeftSpot, overheadNeutralSpot, allLights };
}

/**
 * Gives the model its materials. brushed: with the brushed metal's streaks; onEye(mesh): what glows.
 * @returns {{ headThemeMeshes: object[], eyeMeshes: THREE.Mesh[] }} the meshes a theme re-dresses ({ mesh, key (Face, Hair, Sweater, or Eyes for
 *   the eyes' cups), lit (its own material), baked (light mode, unlit), irid (iridescent mode's), shadow }), and the eyes
 */
export function dressHead(model, { shadowMask, anisotropy = 1, brushed = true, onEye = null }) {
  const headThemeMeshes = [], eyeMeshes = [];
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

  // Helper: set max anisotropy on all textures a material may use
  function setMaterialMaxAnisotropy(mat){
    if (!mat) return;
    const maybeSet = (tex)=>{ if (tex && tex.isTexture) tex.anisotropy = Math.max(tex.anisotropy || 1, anisotropy); };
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
          takeFillet(child); // (its vertex colours are data: edgeFillet.js)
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
              onEye?.(child);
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
                  shader.uniforms.shadowMask = { value: shadowMask };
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
          patchHeadMaterial(mat, cfgKey, child, brushed);
          mat.needsUpdate = true;
          headThemeMeshes.push({ mesh: child, key: cfgKey, lit: mat, baked: null, irid: null, shadow: cfgKey === 'Face' ? shadowMask : null });
      }
  });
  return { headThemeMeshes, eyeMeshes };
}

// The head's look, shared by its materials (headLook). uTheme blends to a baked theme's texel (see headLook), after tone
// mapping, so the bake shows as it was baked. Where the iridescent light has reached (iridCover, iridescence.js), its
// look replaces both: worked out first, so past the light's edge the shader stops there and never pays for the
// scene's lights (the hair turns to glass: premultiplied, see applySceneTheme). Added on top of the material's own
// onBeforeCompile; each kind of material gets its own program cache key, as the wrapped functions read the same.
function patchHeadMaterial(mat, key, mesh, brushed_) {
  const prev = mat.onBeforeCompile;
  const brush = BRUSH[key] && brushed_ ? BRUSH[key] : null;
  const glass = key === 'Hair';
  const rest = restUniforms(mesh);
  const fillet = filletOf(mesh, key);
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev.call(mat, shader, r);
    shader.uniforms.uBody = headLook.uBody;
    shader.uniforms.uTheme = headLook.uTheme;
    shader.uniforms.uBaked = headLook.uBaked;
    shader.uniforms.mapTheme = headLook.maps[key] || headLook.maps.Face;
    Object.assign(shader.uniforms, iridUniforms, rest);
    shader.vertexShader = (glass ? '#define IRID_TIP\n' : '') + IRID_VERTEX_PARS +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + IRID_VERTEX_MAIN);
    let frag = shader.fragmentShader;
    const streaks = !!(brush && mat.map);
    if (streaks) {
      // Brushed metal (brushedMetal.js): fine streaks along the model's brush UVs, which the lights pick out.
      Object.assign(shader.uniforms, brushUniforms(mat.map));
      shader.vertexShader = BRUSH_VERTEX_PARS + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n' + BRUSH_VERTEX_MAIN);
    }
    const brushed = streaks ? (f) => brushLighting(brush, f, fillet ? 'filletGrooves(brushRow)' : '') : null;
    if (fillet) { // its edges rounded (edgeFillet.js)
      shader.vertexShader = FILLET_VERTEX_PARS + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + FILLET_VERTEX_MAIN);
      frag = filletLighting(fillet, frag, brushed);
    } else if (brushed) frag = brushed(frag);
    shader.fragmentShader = 'uniform float uBody;\nuniform float uTheme;\nuniform float uBaked;\nuniform sampler2D mapTheme;\n' +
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
        ${fillet ? 'iN = filletRound(iN, gl_FrontFacing ? 1.0 : -1.0);' : ''}
        iridPlain = iN;
        iridSoft = iridSoftness(iN);
        ${fillet && fillet.sheen ? 'iridLine = filletRim(vNormal);' : ''}
        vec3 iPaint = texture2D(map, vUv).rgb;
        float iShadow = ${key === 'Face' ? 'texture2D(shadowMask, vUv).r' : '0.0'};
        iW = iridCover(gl_FragCoord.xy, ${IRID_LAG}, iEdge);
        ${streaks ? `{
          vec2 iBr = brushReadLacquer();
          iridSoft += brushUnseen();
          iN = brushTiltLacquer(iN, iBr, -vViewPosition);
          iridStreak = iBr.x;
          iPaint *= 1.0 + ${brush.colour.toFixed(3)} * iBr.x;
        }` : ''}
        if (iW > 0.0005) {
          iC = iridSurface(iPaint, iShadow, iN, vTip);
          ${fillet ? `iC.rgb *= 1.0 + filletGlint(${fillet.lacquer.toFixed(3)}, iridStreak);` : ''}
          ${glass ? 'iC = iridThroughGlass(iC, iN, vTip);' : ''}
        }
        if (iW > 0.9985) { gl_FragColor = iC + vec4(iridEdgeLight(iN, iEdge) * iC.a, 0.0); return; }
      }
      #endif`).replace('#include <tonemapping_fragment>', `
      ${key === 'Sweater' ? `
      {
        // Red rim on the sweater's edges: where the surface turns away from the (orthographic) camera. It depends only
        // on the normal, so left and right match whatever the lights and the painted texture do. It ends round the
        // collar, before its front (as the red room's white one does, iridescence.js).
        float swRim = (1.0 - clamp(abs(normal.z), 0.0, 1.0)) * smoothstep(0.09, 0.19, abs(vIridRest.x + 0.015));
        gl_FragColor.rgb *= uBody;
        gl_FragColor.rgb += ${SWEATER_RIM_COLOUR} * ${SWEATER_RIM_STRENGTH.toFixed(3)} * pow(swRim, ${SWEATER_RIM_POWER.toFixed(2)});
      }` : ''}
      #include <tonemapping_fragment>
      #ifdef USE_UV
      if (uTheme > 0.0005 || uDawn.w > 0.5) {
        vec3 tC = texture2D(mapTheme, vUv).rgb;
        float tD = dawnAt(gl_FragCoord.xy, ${DAWN_LAG});
        gl_FragColor.rgb = mix(gl_FragColor.rgb, tC, uBaked * mix(uTheme, uDawn.z, tD));
        // Contact's light on its way up: warm, from below, on what faces down and along the edges
        gl_FragColor.rgb += 4.0 * tD * (1.0 - tD) * vec3(0.60, 0.21, 0.08) * (0.10 + 0.55 * max(-normal.y, 0.0) + 0.55 * pow(1.0 - clamp(abs(normal.z), 0.0, 1.0), 2.0));
      }
      if (iW > 0.0005) gl_FragColor = mix(vec4(gl_FragColor.rgb, 1.0), iC, iW);
      if (iW > 0.0005) gl_FragColor.rgb += iridEdgeLight(normal, iEdge) * gl_FragColor.a;
      #endif`);
  };
  mat.customProgramCacheKey = () => 'head-' + key + (brush ? '-brush' : '') + (fillet ? '-fillet' : '');
}

const DAWN_LAG = '0.10'; // Contact's light reaches the head this much after the room behind it (screen heights)
const SWEATER_RIM_COLOUR = 'vec3(0.9, 0.07, 0.04)'; // the red key lights' colour
const SWEATER_RIM_STRENGTH = 0.5; // raise for a brighter rim
const SWEATER_RIM_POWER = 3.0; // higher: thinner, only at the very edge
export const SWEATER_BODY_LEVEL = 0.75; // the lit faces' brightness (1 = as the lights leave them); low keeps mostly the silhouette
export const SWEATER_BODY_LEVEL_WASH = SWEATER_BODY_LEVEL * 1.3; // the same while section 2's red wash covers the scene (the room's light is up)
// A baked theme's eyes: its eye colour, flat (headLook.eyeTheme).
// The cups (mapKey 'Eyes', the eyes' socket lining) take the theme's bake instead, like the head. The iridescent light
// has eyes of its own, alight all over (iridEye in iridescence.js), which the eyes' surfaces show once the light has
// reached them.
export const _eyeGlow = { value: 1 };
const _eyeRig = {
  eyes: null, // each { bone (eyeAim), at: the ball's middle, in the bone's parent }, the one on the left of the screen first
  h: 1, ball: { value: [new THREE.Vector4(), new THREE.Vector4()] }, iris: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  dir: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] },
};
/** Where the balls are, from the gaze's bones at rest (tools/head/migrations/21: each 0.8 behind its disc, 4.898 apart). */
export function placeEyes(model) {
  const bones = ['R', 'L'].map((s) => model.getObjectByName('eyeAim' + s) || model.getObjectByName('eyeAim.' + s));
  if (bones.some((b) => !b)) return;
  model.updateMatrixWorld(true);
  const at = bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
  const unit = at[0].distanceTo(at[1]) / 4.898;
  const eyes = bones.map((bone, i) => {
    const forward = new THREE.Vector3(0, 1, 0).transformDirection(bone.matrixWorld);
    return { bone, x: at[i].x, at: bone.parent.worldToLocal(at[i].clone().addScaledVector(forward, -0.415 * unit)) };
  }).sort((a, b) => a.x - b.x);
  const { ball, iris, lift } = IRID_EYE;
  _eyeRig.h = (Math.sqrt(ball * ball - iris * iris) + lift) * unit;
  for (let i = 0; i < 2; i++) { _eyeRig.ball.value[i].w = ball * unit; _eyeRig.iris.value[i].w = iris * unit; }
  _eyeRig.eyes = eyes;
}
const _eyeV = new THREE.Vector3(), _eyeD = new THREE.Vector3();
function aimEyes(_renderer, _scene, cam) {
  if (!_eyeRig.eyes || iridUniforms.uIridOn.value === 0) return;
  for (let i = 0; i < 2; i++) {
    const { bone, at } = _eyeRig.eyes[i], B = _eyeRig.ball.value[i], R = _eyeRig.iris.value[i];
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
    shader.uniforms.uBaked = headLook.uBaked;
    shader.uniforms.uEyeTheme = headLook.eyeTheme;
    if (mapKey) shader.uniforms.mapTheme = headLook.maps[mapKey];
    Object.assign(shader.uniforms, iridUniforms, { uEyeGlow: _eyeGlow, uEyeBall: _eyeRig.ball, uEyeIris: _eyeRig.iris, uEyeDir: _eyeRig.dir, uEyeMid: { value: eyeMid } });
    const target = mapKey ? 'texture2D(mapTheme, vUv).rgb' : 'uEyeTheme';
    shader.vertexShader = IRID_EYE_VERTEX_PARS + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + IRID_EYE_VERTEX_MAIN);
    shader.fragmentShader = 'uniform float uTheme;\nuniform float uBaked;\nuniform vec3 uEyeTheme;\n' +
      (mapKey ? 'uniform sampler2D mapTheme;\n' : '') + IRID_COVER_GLSL + IRID_LIGHT_GLSL + IRID_EYE_GLSL +
      shader.fragmentShader.replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
      if (uTheme > 0.0005 || uDawn.w > 0.5) {
        vec3 tC = ${target};
        gl_FragColor.rgb = mix(gl_FragColor.rgb, tC, uBaked * mix(uTheme, uDawn.z, dawnAt(gl_FragCoord.xy, ${DAWN_LAG})));
      }
      if (uIridOn > 0.5) {
        float iW = iridEyeCover(gl_FragCoord.xy);
        if (iW > 0.0005) gl_FragColor.rgb = mix(gl_FragColor.rgb, iridEye(), iW);
      }`);
  };
  mat.customProgramCacheKey = () => 'head-eye' + (mapKey ? '-cup' : '');
}

// The hair is glass in it: drawn after everything solid, over what is behind it, and in one go. three r130 draws a
// transparent two-sided mesh twice a frame, its far faces and then its near ones, as two other kinds of material: their
// shaders were made on the spot (0.6 s of the first scroll into section 2), and the hair's 25,000 triangles went
// through twice in every frame after. They are in order as they are (prepareHairGlass).
export function drawOnce(mesh) {
  let held = null;
  mesh.onBeforeRender = (_r, _s, _c, _g, material) => { if (material.transparent) { held = material; held.transparent = false; } };
  mesh.onAfterRender = () => { if (held) { held.transparent = true; held = null; } };
}

/** The red room's settings where section 2's words aren't there to light him: the film (main.js, IS_FILM) and the phones' real head. They take the light the
 *  words add as an even share, and nothing but the hair's glass answers to them. (Before its materials are made.) */
export function quietRed(tablet = false) {
  const { white } = IRID.Face, { letters } = IRID.Sweater, share = 0.4;
  if (tablet) white.gain += share * white.words;
  IRID.Sweater.sheen += share * letters.gain;
  white.words = letters.gain = 0; white.grooves = 0.1; white.even = 1;
}
