// Phones that can: the real head in place of its film, while the page rests in the dark light, so that it turns as on a computer: on its neck's
// bone, its eyes first, the lights sliding over the metal (the film has one view of it, and moved along its relief it looked like a bent photo).
//
// It is drawn into the film's own place. scene.js puts the room, the glass, the words and the sparks round a picture of the head and its depth,
// whichever of the two they come from, and the film was shot from this very head (headModel.js, headFilm.js). It keeps the film's time and its
// moves (loop.mjs: the wind, the breath, the look aside), so as one takes over from the other both show the same moment.
//
// It shares scene.js's graphics context: two would have the pictures copied from one to the other at every frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectPass, BloomEffect, ShaderPass, HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';
import { createHeadLights, dressHead, placeEyes, GRADE, BLOOM, SHOULDER_BREATH, CHIN_BREATH_RAD } from '../headModel.js';
import { BRUSH } from '../brushedMetal.js';
import { createHeadExpressions } from '../headExpressions.js';
import { createEyeLook } from '../eyeLook.js';
import { LOOP, aside, ASIDE } from './loop.mjs';
import headUrl from '../assets/head_packed.glb';
import maskUrl from '../assets/Head_Shadowmask.png';
import roomUrl from '../assets/hdri_bg.hdr';

const DEG = Math.PI / 180;
const SAMPLES = 4;                 // edge smoothing, which a phone's graphics chip has nearly for free
const BLINK = [0.35, 0.85, 1, 0.9, 0.62, 0.34, 0.12]; // (film.mjs: how far shut, a film's frame each)
const WIDER = 0.55;                // the brushed grooves, as wide as the film has them (main.js, IS_FILM): finer, they blur at this size
const EDGE = 0x1b0b10;             // what shows through the head's softened edges: about the dark room behind it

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
  for (const b of Object.values(BRUSH)) { b.rows *= WIDER; b.depth /= WIDER; }
  shadowMask.flipY = false;
  shadowMask.anisotropy = anisotropy;
  const bloom = new EyesBloom(BLOOM);
  const { eyeMeshes } = dressHead(model, { shadowMask, anisotropy, brushed: true });
  for (const m of new Set(eyeMeshes.map((e) => e.material))) marked(m);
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
  const grade = new EffectPass(camera, bloom, new HueSaturationEffect(GRADE), new BrightnessContrastEffect(GRADE));
  grade.renderToScreen = false;
  const lit = new THREE.WebGLMultisampleRenderTarget(W, H, { stencilBuffer: false }), picture = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
  const far = new THREE.WebGLMultisampleRenderTarget(W, H, { stencilBuffer: false });
  lit.samples = far.samples = SAMPLES;
  for (const t of [lit, picture, far]) t.texture.generateMipmaps = false;
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  let plain = null;
  const copyOf = (t) => { plain ??= new THREE.WebGLRenderTarget(W, H); renderer.setRenderTarget(plain); renderer.clear(); scene.overrideMaterial = depth; [camera.near, camera.far] = meta.near; camera.updateProjectionMatrix(); renderer.render(scene, camera); scene.overrideMaterial = null; camera.near = 1; camera.far = 400; camera.updateProjectionMatrix(); return plain; };
  const glOf = (target) => renderer.properties.get(target.texture).__webglTexture;

  const edge = new THREE.Color(EDGE);
  function render() {
    renderer.info.reset();
    renderer.setRenderTarget(lit);
    renderer.setClearColor(edge, 1);
    renderer.clear();
    renderer.render(scene, camera);
    grade.render(renderer, lit, picture, 0.016);
    // (The film's: near white, far black, over the depths head.json names.)
    const { near, far: end } = camera;
    [camera.near, camera.far] = meta.near; camera.updateProjectionMatrix();
    scene.overrideMaterial = depth;
    renderer.setRenderTarget(far);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    camera.near = near; camera.far = end; camera.updateProjectionMatrix();
  }

  let shut = false;
  /** The film's moment t (s), and how much further he looks: [to the right, up] (degrees), lead: how far his head still has to go there. */
  function pose(t, look, lead, dt, blink, steady = 0) {
    const s = LOOP(t);
    mixer.setTime(s.wind);
    if (blink >= 0 || shut) {
      face.rest();
      shut = blink >= 0;
      if (shut) { face.closeEyes(BLINK[blink]); for (let i = 0; i < 20; i++) face.update(0.05, {}); }
    }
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
    renderer.compile(scene, camera);
  });
  const beside = gl.getExtension('KHR_parallel_shader_compile');
  for (let i = 0; beside && i < 100 && renderer.info.programs.some((p) => !gl.getProgramParameter(p.program, beside.COMPLETION_STATUS_KHR)); i++) await new Promise((r) => setTimeout(r, 40));
  drawing(render);

  return {
    /** One frame: its picture and its depth, as textures for scene.js. */
    draw(t, look, lead, dt, blink, steady) {
      drawing(() => { pose(t, look, lead, dt, blink, steady); render(); });
      return { picture: glOf(picture), depth: glOf(far) };
    },
    /** One frame's picture or depth, read back (tests). */
    read(which, t, look = [0, 0], blink = -1) {
      let out;
      drawing(() => {
        for (let i = 0; i < 40; i++) pose(t, look, [0, 0], 0.1, blink);
        render();
        out = new Uint8Array(W * H * 4);
        renderer.readRenderTargetPixels(which === 'depth' ? copyOf(far) : picture, 0, 0, W, H, out);
      });
      return out;
    },
    size: [W, H],
  };
}
