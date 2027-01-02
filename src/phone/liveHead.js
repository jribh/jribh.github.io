// Phones that can: the real head in place of its film, so that it turns as on a computer: on its neck's
// bone, its eyes first, the lights sliding over the metal (the film has one view of it, and moved along its relief it looked like a bent photo).
//
// It is drawn into the film's own place. scene.js puts the room, the glass, the words and the sparks round a picture of the head and its depth,
// whichever of the two they come from, and the film was shot from this very head (headModel.js, headFilm.js). As in the film there is a picture for
// each light, dark, red and light, of which only those that show are drawn: two while one comes over the other. It keeps the film's time and its
// moves (loop.mjs: the wind, the breath, the look aside), so as one takes over from the other both show the same moment.
//
// It shares scene.js's graphics context: two would have the pictures copied from one to the other at every frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectPass, BloomEffect, ShaderPass, HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';
import { createHeadLights, dressHead, placeEyes, drawOnce, quietRed, headLook, blackMaterial, GRADE, BLOOM, SHOULDER_BREATH, CHIN_BREATH_RAD } from '../headModel.js';
import { BRUSH } from '../brushedMetal.js';
import { IRID, IRID_BLOOM, iridUniforms as U, IRID_COVER_GLSL, IRID_ROOM_GLSL, createIridMaterial, prepareHairGlass, setHairSorted } from '../iridescence.js';
import { createHeadExpressions } from '../headExpressions.js';
import { createEyeLook } from '../eyeLook.js';
import { LOOP, aside, ASIDE } from './loop.mjs';
import headUrl from '../assets/head_packed.glb';
import maskUrl from '../assets/Head_Shadowmask.png';
import roomUrl from '../assets/hdri_bg.hdr';
import themes from '../assets/head-themes/index.js';

const DEG = Math.PI / 180;
const SAMPLES = 4;                 // edge smoothing, which a phone's graphics chip has nearly for free
const WIDER = 0.55;                // the brushed grooves, as wide as the film has them (main.js, IS_FILM): finer, they blur at this size
// What shows through the head's softened edges: about the room behind it. (The red one is drawn, as the hair's glass shows it: redRoom.)
const EDGE = { dark: 0x1b0b10, red: 0x000000, light: 0xede0d2 };
const EYES = { dark: 0x0053ED, light: themes.light.eye || 0xF6EEE2 }, GLOWS = 6; // (main.js: THEME, baseEyeIntensity)
const MOODS = { dark: null, red: 'intrigued', light: 'warm' }; // (film.mjs: LIGHTS)
let set = false; // (the settings he shares with the computer's head, made over for a phone: once)
const CALM = (ms) => new Promise((r) => setTimeout(r, ms));

/** Has the files on their way before they are needed. */
export const fetchAhead = () => Promise.all([headUrl, maskUrl, roomUrl].map((u) => fetch(u, { priority: 'low' }).then((r) => r.blob()).catch(() => {})));

/** The eyes' bloom, as SelectiveBloomEffect has it on a computer. That draws the head's depth twice more to find them; here they have left their
 *  mark in the picture's alpha (marked), softened along their edges with the rest. */
class EyesBloom extends BloomEffect {
  constructor(options) {
    super(options);
    this.only = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: { inputBuffer: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: 'uniform sampler2D inputBuffer; varying vec2 vUv; void main() { vec4 c = texture2D(inputBuffer, vUv); gl_FragColor = vec4(c.rgb * (1.0 - c.a), 1.0); }',
    }));
    this.eyes = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  }
  update(renderer, input, dt) { this.only.render(renderer, input, this.eyes); super.update(renderer, this.eyes, dt); }
  setSize(w, h) { super.setSize(w, h); this.eyes.setSize(w, h); }
}
/** Has a glowing material leave its mark. */
function marked(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, r) => {
    before.call(material, shader, r);
    const end = shader.fragmentShader.lastIndexOf('}');
    shader.fragmentShader = shader.fragmentShader.slice(0, end) + '  gl_FragColor.a = 0.0;\n}';
  };
  material.customProgramCacheKey = () => key + '-marked';
}

/**
 * @param {WebGL2RenderingContext} gl   scene.js's
 * @param {object} meta                 head.json: the film's frame and its depths
 * @param {number} scale                its picture's size, in the film's
 */
export async function createLiveHead({ gl, meta, scale = 1 }) {
  const W = Math.round(meta.w * scale), H = Math.round(meta.h * scale);
  // (Asked for together; only what comes after needs the page's thread.)
  const manager = new THREE.LoadingManager(), load = (loader, url) => new Promise((done, failed) => loader.load(url, done, undefined, failed));
  const gltf = new GLTFLoader(manager);
  gltf.setMeshoptDecoder(MeshoptDecoder);
  const [file, shadowMask, sky] = await Promise.all([load(gltf, headUrl), load(new THREE.TextureLoader(manager), maskUrl), load(new RGBELoader(manager), roomUrl)]);

  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl });
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.physicallyCorrectLights = true;
  renderer.autoClear = false;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  /** Draws with three.js, and leaves the context as scene.js expects it. */
  function drawing(draw) {
    renderer.resetState();
    draw();
    renderer.setRenderTarget(null);
    renderer.resetState();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindVertexArray(null);
  }

  // ---- the scene: the head and its lights, as in main.js
  const scene = new THREE.Scene(), model = file.scene;
  scene.position.x = 0.35; // (SCENE_BASE_X: centres the off-centre model)
  const [cx, foot, width] = meta.frame;
  const camera = new THREE.OrthographicCamera(cx - width / 2, cx + width / 2, foot + width * meta.h / meta.w, foot, 1, 400);
  camera.position.z = 200;
  createHeadLights(scene);
  if (!set) { set = true; for (const b of Object.values(BRUSH)) { b.rows *= WIDER; b.depth /= WIDER; } quietRed(); }
  shadowMask.flipY = false;
  shadowMask.anisotropy = anisotropy;
  const bloom = new EyesBloom(BLOOM);
  const { eyeMeshes, headThemeMeshes: parts } = dressHead(model, { shadowMask, anisotropy, brushed: true });
  const glowing = [...new Set(eyeMeshes.map((e) => e.material))];
  glowing.forEach(marked);
  const mixer = new THREE.AnimationMixer(model), wind = THREE.AnimationClip.findByName(file.animations, 'Wind');
  if (wind) mixer.clipAction(wind).play();
  const bones = {};
  model.traverse((o) => { if (o.isBone && /^(Chin|Left_shoulder|Right_shoulder)$/.test(o.name)) bones[o.name] = o; });
  scene.add(model);
  const eyes = createEyeLook(model), face = createHeadExpressions(model, file.animations);
  window.__headExpr?.auto(false); // (its looks are the film's)
  eyes.start(); face.start();
  placeEyes(model);
  const shoulders = [bones.Left_shoulder, bones.Right_shoulder].filter(Boolean).map((bone) => ({ bone, y: bone.position.y }));

  // ---- its picture, graded and with the eyes' bloom, and its depth
  const colour = new HueSaturationEffect(GRADE), tone = new BrightnessContrastEffect(GRADE), grade = new EffectPass(camera, bloom, colour, tone);
  grade.renderToScreen = false;
  const lit = new THREE.WebGLMultisampleRenderTarget(W, H, { stencilBuffer: false });
  const pictures = Object.fromEntries(['dark', 'red', 'light'].map((l) => [l, new THREE.WebGLRenderTarget(W, H, { depthBuffer: false })]));
  const far = new THREE.WebGLMultisampleRenderTarget(W, H, { stencilBuffer: false });
  lit.samples = far.samples = SAMPLES;
  for (const t of [lit, far, ...Object.values(pictures)]) t.texture.generateMipmaps = false;
  // (In its alpha, how much of what is behind shows through: the ends of the hair, where it is glass.)
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float aTip;\nvarying float vTip;\n' + shader.vertexShader.replace('#include <begin_vertex>', 'vTip = aTip;\n#include <begin_vertex>');
    const end = shader.fragmentShader.lastIndexOf('}'), { root, glass } = IRID.Hair;
    shader.fragmentShader = 'varying float vTip;\n' + shader.fragmentShader.slice(0, end) + `  gl_FragColor.a = 1.0 - mix(${root.toFixed(3)}, ${glass.toFixed(3)}, smoothstep(0.0, 0.85, vTip));\n}`;
  };
  const glOf = (target) => renderer.properties.get(target.texture).__webglTexture;

  // ---- the lights
  const has = new Set(['dark']), edge = new THREE.Color(), discs = eyeMeshes.filter((e) => e.material.name !== 'Eye outer'), hair = parts.find((h) => h.key === 'Hair');
  const redRoom = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: U, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `${IRID_COVER_GLSL}${IRID_ROOM_GLSL} void main() { vec2 s = gl_FragCoord.xy / uIridRes; gl_FragColor = vec4(iridRoom(vec2((s.x - 0.5) * uIridRes.x / uIridRes.y, s.y), vec3(0.0)), 1.0); }`,
  }));
  redRoom.frustumCulled = false; redRoom.renderOrder = -1000; redRoom.visible = false;
  scene.add(redRoom);
  U.uIridRes.value.set(W, H); U.uIridHead.value.set(scene.position.x, 17, 11); U.uIridLight.value.set(0.06, 0.8); U.uIridTime.value = 2.5; // (as the film has them)
  U.uIridZone.value.set(0, 0.6, 9, 1); U.uEyeSun.value = -1; U.uIridShift.value = 0;
  let worn = '';
  /** Dresses him for a light, as main.js does where it has all of the picture (applySceneTheme). */
  function wear(light) {
    if (worn === light) return;
    worn = light;
    const red = light === 'red', day = light === 'light';
    U.uIridOn.value = red ? 2 : 0;
    U.uDawn.value.set(day ? 1.55 : -10, 0.3, 1, day ? 2 : 0);
    for (const h of parts) h.mesh.material = (red ? h.irid : day ? h.baked : null) || h.lit;
    setHairSorted(hair.mesh, red);
    for (const e of discs) e.visible = !red;
    redRoom.visible = red;
    blackMaterial.color.set(day ? themes.light.black : 0x000000);
    for (const m of glowing) { m.emissive.set(EYES[day ? 'light' : 'dark']); m.emissiveIntensity = GLOWS; }
    bloom.intensity = red ? IRID_BLOOM : BLOOM.intensity;
    colour.hue = day ? 0 : GRADE.hue; colour.saturation = day ? 0 : GRADE.saturation;
    tone.brightness = day ? 0 : GRADE.brightness; tone.contrast = day ? 0 : GRADE.contrast;
  }
  function render(lights) {
    renderer.info.reset();
    for (const light of lights) {
      wear(light);
      renderer.setRenderTarget(lit);
      renderer.setClearColor(edge.set(EDGE[light]), 1);
      renderer.clear();
      renderer.render(scene, camera);
      grade.render(renderer, lit, pictures[light], 0.016);
    }
    // (The film's: near white, far black, over the depths head.json names.)
    const { near, far: end } = camera, room = redRoom.visible;
    redRoom.visible = false;
    [camera.near, camera.far] = meta.near; camera.updateProjectionMatrix();
    scene.overrideMaterial = depth;
    renderer.setRenderTarget(far);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    camera.near = near; camera.far = end; camera.updateProjectionMatrix();
    redRoom.visible = room;
  }
  const drawn = () => ({ dark: glOf(pictures.dark), red: glOf(pictures.red), light: glOf(pictures.light), depth: glOf(far) });

  let winked = -1;
  /** The film's moment t (s), and how much further he looks: [to the right, up] (degrees), lead: how far his head still has to go there. */
  function pose(t, look, lead, dt, blink, steady = 0, mood = null) {
    const s = LOOP(t);
    mixer.setTime(s.wind);
    face.setMood(mood);
    if (blink === 0 && winked !== 0) face.play('blink');
    winked = blink;
    face.update(dt, {});
    // (look has the head's own look aside taken out of it: the eyes leave theirs out, and go by what is left.)
    const own = 1 - steady, back = steady * aside(t), to = [look[0] + back * ASIDE.right, look[1] + back * ASIDE.up];
    eyes.update(dt, { aim: { x: own * s.gaze[0] + to[0] / 25, y: own * s.gaze[1] - to[1] / 25 }, lead: { x: lead[0] / 25, y: -lead[1] / 25 } }, 0);
    const right = (s.right + look[0]) * DEG, up = (s.up + look[1]) * DEG;
    bones.Chin.rotation.set(Math.PI / 2 - up - CHIN_BREATH_RAD * s.breath, -right / 2.5, -right);
    for (const { bone, y } of shoulders) bone.position.y = y + SHOULDER_BREATH * s.breath;
  }

  // Made ready out of sight: the lights' reflections, every shader (built beside the page where the browser can), one picture.
  drawing(() => {
    sky.mapping = THREE.EquirectangularReflectionMapping;
    const round = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(1, 60, 40), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide }));
    ball.rotation.y = -Math.PI / 2;
    round.add(ball);
    const maker = new THREE.PMREMGenerator(renderer);
    scene.environment = maker.fromScene(round).texture;
    maker.dispose();
    grade.initialize(renderer, false);
    // (The blur's reach is so many pixels: the same share of the picture as the film's, which was drawn at twice its size.)
    bloom.resolution.width = meta.w; bloom.resolution.height = meta.h;
    grade.setSize(W, H);
    pose(0, [0, 0], [0, 0], 0.016, -1);
    wear('dark');
    renderer.compile(scene, camera);
  });
  const beside = gl.getExtension('KHR_parallel_shader_compile');
  const built = async () => { for (let i = 0; beside && i < 100 && !gone() && renderer.info.programs.some((p) => !gl.getProgramParameter(p.program, beside.COMPLETION_STATUS_KHR)); i++) await CALM(40); };
  const gone = () => gl.isContextLost();
  await built();
  drawing(() => render(['dark']));

  /** A light's materials, its shaders and one picture, out of sight; each step once calm() says that the page stands still. */
  async function bring(light, calm) {
    if (light === 'red') {
      hair.mesh.renderOrder = 1;
      drawOnce(hair.mesh);
      await prepareHairGlass(hair.mesh, parts.find((h) => h.key === 'Face').mesh);
      for (const h of parts) if (h.key !== 'Eyes' && h.lit.map) h.irid = createIridMaterial({ mesh: h.mesh, key: h.key, lit: h.lit, shadow: h.shadow, brush: BRUSH[h.key] || null });
    } else {
      // (Decoded beside the page, and handed over one at a time: the hair's alone takes a phone a few frames.)
      for (const [key, url] of Object.entries(themes.light.maps)) {
        const res = await fetch(url, { priority: 'low' });
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        const bits = await createImageBitmap(await res.blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const tex = new THREE.Texture(bits), own = parts.find((h) => h.key === key)?.lit.map;
        tex.flipY = false; tex.anisotropy = anisotropy; tex.wrapS = tex.wrapT = own ? own.wrapS : THREE.ClampToEdgeWrapping;
        if (own) { tex.offset.copy(own.offset); tex.repeat.copy(own.repeat); tex.rotation = own.rotation; tex.center.copy(own.center); } // (gltfpack's UVs: main.js, lightMaps)
        tex.needsUpdate = true;
        await calm();
        if (gone()) return;
        drawing(() => renderer.initTexture(tex));
        bits.close();
        headLook.maps[key].value = tex;
        // (Not the eyes' cups: their own material shows the map too, and has them glow with the eyes.)
        for (const h of parts) if (h.key === key && key !== 'Eyes') h.baked = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: h.lit.side });
      }
    }
    await calm();
    if (gone()) return;
    drawing(() => { wear(light); renderer.compile(scene, camera); });
    await built();
    await calm();
    if (gone()) return;
    drawing(() => render([light]));
    has.add(light);
  }

  return {
    /** The lights he can be drawn in so far. */
    has, bring,
    /** One frame: his picture in each of these lights, and his depth, as textures for scene.js. */
    draw(t, look, lead, dt, blink, steady, lights) {
      drawing(() => { pose(t, look, lead, dt, blink, steady, MOODS[lights[lights.length - 1]]); render(lights); });
      return drawn();
    },
    /** Lets go of the page's canvas (its context is gone, and all of his with it). */
    leave() { renderer.dispose(); },
    /** ... or gives back what he holds on the graphics chip. */
    free() {
      drawing(() => {
        const textures = new Set([shadowMask, scene.environment, ...Object.values(headLook.maps).map((m) => m.value)]), materials = new Set([depth]);
        for (const h of parts) for (const m of [h.lit, h.irid, h.baked]) if (m) materials.add(m);
        model.traverse((o) => { o.geometry?.dispose(); o.skeleton?.dispose?.(); for (const m of [].concat(o.material || [])) materials.add(m); });
        for (const m of materials) { if (m.map) textures.add(m.map); m.dispose(); }
        for (const t of textures) t?.dispose();
        for (const t of [lit, far, ...Object.values(pictures)]) t.dispose();
        grade.dispose();
      });
      renderer.dispose();
    },
    /** How long the graphics chip takes for one of his pictures (ms). Waits for it. */
    time() {
      const one = new Uint8Array(4), frames = 5;
      let from = 0;
      drawing(() => {
        const wait = () => renderer.readRenderTargetPixels(pictures.dark, 0, 0, 1, 1, one);
        for (let i = 0; i < 3; i++) render(['dark']); // (it has to get up to speed first)
        wait();
        from = performance.now();
        for (let i = 0; i < frames; i++) render(['dark']);
        wait();
      });
      return (performance.now() - from) / frames;
    },
    /** One frame's picture in a light, or 'depth', read back (tests). */
    read(which, t, look = [0, 0]) {
      const out = new Uint8Array(W * H * 4), light = which === 'depth' ? 'red' : which;
      drawing(() => {
        for (let i = 0; i < 60; i++) pose(t, look, [0, 0], 0.1, -1, 0, MOODS[light]);
        render([light]);
        if (which !== 'depth') { renderer.readRenderTargetPixels(pictures[light], 0, 0, W, H, out); return; }
        renderer.resetState();
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, renderer.properties.get(far).__webglFramebuffer);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out);
      });
      return out;
    },
    size: [W, H],
  };
}
