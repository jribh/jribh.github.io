import * as THREE from 'three';
import { Effect, EffectPass, Pass, KawaseBlurPass, KernelSize } from 'postprocessing';
import { iridUniforms } from '../iridescence.js';
import { DITHER_GLSL, PYR_GLSL, REED_BEND_GLSL, reededParams, computeFluteWidthPx, pebblePixels, reededFrag, GRAIN_GLSL, grainStrength, BOTTOM_BLUR, CALM, bottomBlurFrag } from './glassGLSL.js';
export { DITHER_GLSL, reededParams, grainStrength, BOTTOM_BLUR, CALM, REED_BEND_GLSL };

// The same for the library's blur, whose passes round too: the contours came back through the frost.
function dither(blurMaterial) {
  const from = 'gl_FragColor=sum*0.25;', frag = blurMaterial.fragmentShader;
  if (!frag.includes(from)) throw new Error('dither: not in the blur shader');
  blurMaterial.fragmentShader = DITHER_GLSL + frag.replace(from, 'gl_FragColor=sum*0.25;gl_FragColor.rgb+=ditherNoise(gl_FragCoord.xy);');
}

let _pebbleTexture = null;
function pebbleTexture() {
  if (_pebbleTexture) return _pebbleTexture;
  const { data, size } = pebblePixels();
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (_pebbleTexture = t);
}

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
      const blur = new KawaseBlurPass({ kernelSize: KernelSize.MEDIUM, resolutionScale: 0.5 });
      dither(blur.blurMaterial);
      return { blur, target };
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

/**
 * The last pass: the picture onto the canvas, with its grain (glassGLSL.js). The canvas may have more pixels than the picture
 * (main.js, _sizeCanvas): then this is where it is enlarged, as the browser did it, so a speck of grain is one of the screen's
 * own pixels however coarsely the scene is drawn. Enlarged with the picture, the specks were soft blots, twice the size.
 */
export class GrainPass extends Pass {
  constructor() {
    super('GrainPass');
    this.needsSwap = false;
    this.fullscreenMaterial = new THREE.ShaderMaterial({
      uniforms: { tPicture: { value: null }, uAmount: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tPicture;
        uniform vec2 uAmount;
        varying vec2 vUv;
        ${GRAIN_GLSL}
        void main() {
          vec4 c = texture2D(tPicture, vUv);
          gl_FragColor = vec4(uAmount.y > 0.0 ? grain(c.rgb, gl_FragCoord.xy, uAmount) : c.rgb, c.a);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.NoBlending,
    });
  }
  /** [on black, in the midtones] (grainStrength) */
  set amount(v) { this.fullscreenMaterial.uniforms.uAmount.value.fromArray(v); }
  get amount() { return this.fullscreenMaterial.uniforms.uAmount.value.toArray(); }
  render(renderer, inputBuffer) {
    this.fullscreenMaterial.uniforms.tPicture.value = inputBuffer.texture;
    renderer.setRenderTarget(null);
    // (three.js takes the canvas to be the picture's size. A hair more, as it rounds down.)
    const pr = renderer.getPixelRatio(), canvas = renderer.domElement;
    renderer.getViewport(_viewport);
    renderer.setViewport(0, 0, (canvas.width + 0.01) / pr, (canvas.height + 0.01) / pr);
    renderer.render(this.scene, this.camera);
    renderer.setViewport(_viewport);
  }
}
const _viewport = new THREE.Vector4();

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
        ${DITHER_GLSL}
        ${PYR_GLSL}
        void main() {
          float t = 1.0 - smoothstep(0.0, uHeight, vUv.y);
          float level = pow(t, 1.35) * uLevels;
          if (level < 0.001) discard;
          vec3 c = level < 1.0 ? PYR_TEX(tBlur1, vUv).rgb : pyramid(vec3(0.0), vUv, level);
          gl_FragColor = vec4(c + ditherNoise(gl_FragCoord.xy), min(level, 1.0));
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

/**
 * How the reeds bend the room at the sun's edge, for what is drawn over the glass and has to keep to that edge as the glass
 * shows it (sceneText.js). In widths of the screen. reed (Vector4): a reed's width, how far its edges look to the side, and
 * how far the scroll has brought the glass in over the left half of the screen and over the right. clear (Vector2): how far
 * from the middle the landing screen's glass begins, and is whole.
 */
export function glassReeds(glass, reed, clear){
  if (!glass) { reed.set(1, 0, 0, 0); return; }
  const at = (key) => glass.uniforms.get(key).value;
  const w = Math.max(1, at('resolution').x), fw = Math.max(at('fluteWidthPx') * at('uFluteScale'), 4);
  const sp = Math.max(0, Math.min(1, at('scrollProgress')));
  const came = 0.66 * sp * sp * (3 - 2 * sp); // (by the sun's edge only so much of it counts: held, in the shader)
  const right = at('splitScreenMode') > 0.5 ? at('rightSideProgress') + (1 - at('rightSideProgress')) * at('uWhole') : 1;
  reed.set(fw / w, at('lens') * fw * 0.5 * (1 + (at('scrollRefractionMultiplier') - 1) * 0.22 * sp) / w, came, came * right);
  clear.set(at('gradientStop1Distance'), at('gradientStop2Distance'));
}

/** How far the scene steps back behind copy, 0..1 (main.js, each frame): the bottom blur and the glass. */
export function setSceneCalm(amount, ...effects){
  for (const effect of effects) {
    const u = effect?.uniforms.get('uCalm');
    if (u) u.value = amount;
  }
}
