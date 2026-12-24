import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute, RenderPass } from 'postprocessing';
import { IRID_COVER_GLSL, iridUniforms } from './iridescence.js';

// How the scene is drawn, for less, with the same picture.

/**
 * Some of the scene's objects as a scene of their own, to be drawn on their own: they stay where they are in the real
 * one, which keeps their places up to date (scene.updateMatrixWorld, once a frame in main.js). Drawn through the real
 * scene with layers instead, the lights came and went between draws, and three.js looked every lit material up again,
 * every frame.
 * @param {() => Array<THREE.Object3D|null>} objects
 */
export function partOf(objects) {
  const part = new THREE.Scene();
  part.autoUpdate = false;
  part.collect = () => { part.children = objects().filter(Boolean); return part; };
  return part;
}

const _colour = new THREE.Color();
/** Clears a packed depth target (RGBADepthPacking) to "as far as can be". */
export function clearToFar(renderer) {
  renderer.getClearColor(_colour);
  const alpha = renderer.getClearAlpha();
  renderer.setClearColor(0xffffff, 1);
  renderer.clear();
  renderer.setClearColor(_colour, alpha);
}

/** The hair's depth where nothing shows through it. How far the sun has come depends a little on which way a strand faces
 *  (IRID_LAG in iridescence.js): whichever way that is, it hasn't reached what is drawn here. */
function solidHair() {
  return new THREE.ShaderMaterial({
    uniforms: iridUniforms, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    vertexShader: /* glsl */`
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${IRID_COVER_GLSL}
      void main() {
        vec3 e;
        if (max(iridCover(gl_FragCoord.xy, 0.16, e), max(iridCover(gl_FragCoord.xy, 0.24, e), iridCover(gl_FragCoord.xy, 0.32, e))) > 0.0005) discard;
        gl_FragColor = vec4(0.0);
      }`,
  });
}

/**
 * The scene, its solid head twice: first its depth alone, then the picture, where only what is in front is lit. The hair is
 * many layers deep, and lighting strands that others then covered was a quarter of the scene's cost on a weak GPU. The
 * depth is pushed back by a hair's breadth, so no driver's rounding can lose a surface against itself.
 * @param {() => THREE.Mesh|null} glass  the hair, while it is glass (section 2): solid only where the sun hasn't reached it.
 *   (Once the sun is everywhere the whole head is drawn as usual: its materials are cheap then.)
 */
export class HeadFirstRenderPass extends RenderPass {
  constructor(scene, camera, head, glass) {
    super(scene, camera);
    this.head = partOf(head);
    this.head.overrideMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    this.glass = glass;
    this.hair = partOf(() => [this.glass()]);
    this.hair.overrideMaterial = solidHair();
  }
  render(renderer, inputBuffer, outputBuffer, deltaTime, stencilTest) {
    const hair = this.glass();
    if (hair && iridUniforms.uIridOn.value > 1.5) { super.render(renderer, inputBuffer, outputBuffer, deltaTime, stencilTest); return; }
    if (this.scene.autoUpdate) this.scene.updateMatrixWorld(); // (the bones are handed to the GPU by the first to draw them)
    this.clearPass.render(renderer, inputBuffer);
    renderer.setRenderTarget(this.renderToScreen ? null : inputBuffer);
    if (hair) hair.visible = false;
    renderer.render(this.head.collect(), this.camera);
    if (hair) { hair.visible = true; renderer.render(this.hair.collect(), this.camera); }
    this.clear = false;
    super.render(renderer, inputBuffer, outputBuffer, deltaTime, stencilTest);
    this.clear = true;
  }
}

const _at = new THREE.Vector3();
/**
 * The bloom works on the part of the screen it can reach: a box round the eyes, the only things that glow. It masked,
 * thresholded and blurred the whole picture, all of it black but for two small discs. Each step still writes last frame's
 * box too, so nothing is left behind as the head moves.
 * @param {object} bloom  a SelectiveBloomEffect
 * @param {() => THREE.Object3D[]} glowing  the meshes that glow (none yet: the whole screen)
 * @param {() => THREE.Object3D[]|null} eyes  two objects at the eyes' middles
 */
export function narrowBloom(bloom, camera, glowing, eyes) {
  const part = partOf(glowing);
  bloom.mainScene = part;
  const BLUR = 40; // px of the picture: how far the blur carries (its kernel's 13 px at half size), with room to spare
  let last = null;
  const full = (w, h) => [0, 0, w, h];
  const box = (w, h) => {
    const two = eyes();
    if (!two) return full(w, h);
    const [a, b] = two.map((o) => { _at.setFromMatrixPosition(o.matrixWorld).project(camera); return [(_at.x + 1) / 2 * w, (_at.y + 1) / 2 * h]; });
    const apart = Math.hypot(a[0] - b[0], a[1] - b[1]), rx = Math.max(apart, 40) + BLUR, ry = Math.max(apart, 40) * 0.8 + BLUR;
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    return [clamp(Math.min(a[0], b[0]) - rx, w), clamp(Math.min(a[1], b[1]) - ry, h), clamp(Math.max(a[0], b[0]) + rx, w), clamp(Math.max(a[1], b[1]) + ry, h)];
  };
  const targets = () => [bloom.depthPass.renderTarget, bloom.renderTargetMasked, bloom.renderTarget, bloom.blurPass.renderTargetA, bloom.blurPass.renderTargetB];
  const update = bloom.update;
  bloom.update = function (renderer, inputBuffer, deltaTime) {
    part.collect(); // (each frame: the head loads long after this is set up, and with nothing in here nothing glows)
    const { width: w, height: h } = inputBuffer;
    const now = bloom.whole ? full(w, h) : box(w, h); // (whole: for comparing)
    const was = last && last.w === w && last.h === h ? last.box : full(w, h);
    last = { w, h, box: now };
    const x0 = Math.min(now[0], was[0]), y0 = Math.min(now[1], was[1]), x1 = Math.max(now[2], was[2]), y1 = Math.max(now[3], was[3]);
    for (const t of targets()) {
      const kx = t.width / w, ky = t.height / h, x = Math.floor(x0 * kx), y = Math.floor(y0 * ky);
      t.scissor.set(x, y, Math.max(1, Math.ceil(x1 * kx) - x), Math.max(1, Math.ceil(y1 * ky) - y));
      t.scissorTest = true;
    }
    update.call(this, renderer, inputBuffer, deltaTime);
  };
}

/**
 * Edge smoothing for devices that are short of time (quality.js): one look round each pixel (FXAA) in place of SMAA's three
 * passes, for about a third of their cost. Thin lines come out a little softer.
 */
export class QuickEdges extends Effect {
  constructor() {
    super('QuickEdges', /* glsl */`
float qeLuma(vec3 c) { return dot(sqrt(max(c, vec3(0.0))), vec3(0.299, 0.587, 0.114)); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float m = qeLuma(inputColor.rgb);
  float nw = qeLuma(texture2D(inputBuffer, uv + vec2(-0.5, 0.5) * texelSize).rgb), ne = qeLuma(texture2D(inputBuffer, uv + vec2(0.5, 0.5) * texelSize).rgb);
  float sw = qeLuma(texture2D(inputBuffer, uv + vec2(-0.5, -0.5) * texelSize).rgb), se = qeLuma(texture2D(inputBuffer, uv + vec2(0.5, -0.5) * texelSize).rgb);
  float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.03, hi * 0.1)) { outputColor = inputColor; return; }
  vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  float ease = max((nw + ne + sw + se) * 0.03125, 0.0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + ease), vec2(-8.0), vec2(8.0)) * texelSize;
  vec3 a = 0.5 * (texture2D(inputBuffer, uv - dir * (1.0 / 6.0)).rgb + texture2D(inputBuffer, uv + dir * (1.0 / 6.0)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(inputBuffer, uv - dir * 0.5).rgb + texture2D(inputBuffer, uv + dir * 0.5).rgb);
  float lb = qeLuma(b);
  outputColor = vec4(lb < lo || lb > hi ? a : b, inputColor.a);
}`, { blendFunction: BlendFunction.NORMAL, attributes: EffectAttribute.CONVOLUTION });
  }
}
