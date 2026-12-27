// Embers: a few sparks rising across the scene, as above a fire, leaning with the same wind as the hair.
//
// Two layers from one shader, both always behind the face. The back layer is in the scene itself, so it is drawn
// under the fluted glass (the reeds bend and frost it), at depths behind the head, some among the hair. The front
// layer is a handful of larger, softer sparks, drawn after the glass in a small pass of its own (as section 2's
// words are, sceneText.js), so they read as nearer than the glass; the scene's depth hides them where the head is.
// They rise slowly but erratically, as embers do: each jerks left and right and sometimes drops on a path of its
// own, at speeds that vary a lot, in the middle three fifths of the screen and never in its top quarter.
//
// Each spark is one instanced quad, a short streak along its path, and the path is worked out in the vertex shader
// from the time, so a frame only sets a few uniforms: one draw call per layer, no per-spark work on the CPU. The
// quads are a few pixels across and blend additively, so the fill cost is small.
//
// The wind: the hair's Wind clip moves its strands; the tips' sway (in the head's own frame, so the head's look
// doesn't count) is measured each frame, eased over about a second, and leans the sparks a little, more the higher
// they've risen. Their
// clock runs at the wind's speed, so when the wind eases further down the page they slow with it.
//
// main.js sets how many show (amount: by section and the scene's calm; dim: none in light mode) and hides the back layer during
// its depth pass: a spark there would stand in front of everything for the glass and the scene's type.
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { iridUniforms } from './iridescence.js';
import { COUNT, COUNT_TOUCH, LOOK, HOT, WARM, COOL, HOT_I, COOL_I, vert, frag, seeds } from './embersGLSL.js';

function makeLayer(n, look, seed) {
  const { aA, aB } = seeds(n, look, seed);
  const geo = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  geo.index = plane.index;
  geo.setAttribute('position', plane.attributes.position);
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(aA, 4));
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(aB, 4));
  geo.instanceCount = n;
  const uniforms = {
    uTime: { value: 0 }, uLift: { value: 0 }, uWind: { value: 0 },
    uWindAmp: { value: look.wind }, uSpread: { value: look.spread }, uWander: { value: look.wander }, uFlutter: { value: look.flutter },
    uCenter: { value: new THREE.Vector2() }, uView: { value: new THREE.Vector2(1, 1) },
    uWidth: { value: look.width }, uLength: { value: look.length }, uPx: { value: 0.03 },
    uHot: { value: new THREE.Color(HOT) }, uWarm: { value: new THREE.Color(WARM) }, uCool: { value: new THREE.Color(COOL) },
    uHotI: { value: new THREE.Color(HOT_I) }, uCoolI: { value: new THREE.Color(COOL_I) }, ...iridUniforms,
    uOpacity: { value: 0 }, uSoft: { value: look.soft },
    tDepth: { value: null }, uHasDepth: { value: 0 }, uNear: { value: 1 }, uFar: { value: 400 }, uDist: { value: 1e9 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = 'Embers';
  return { mesh, uniforms, geo, n, look };
}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene            the 3D scene (the back layer goes in it)
 * @param {THREE.OrthographicCamera} o.camera
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => (THREE.WebGLRenderTarget|null)} [o.getDepthTarget]  the scene's depth (main.js): the front layer hides behind the head
 * @param {boolean} [o.touch]              a phone or tablet: fewer sparks
 */
export function createEmbers({ scene, camera, renderer, getDepthTarget = () => null, touch = false }) {
  const counts = touch ? COUNT_TOUCH : COUNT;
  const back = makeLayer(counts.back, LOOK.back, 7);
  back.mesh.renderOrder = 0.5; // after the head's solid parts, before those that turn to glass (main.js): seen through them
  back.mesh.visible = false;
  scene.add(back.mesh);
  // The front layer has no depth: it is over everything, the head included.
  const front = makeLayer(counts.front, LOOK.front, 23);
  front.mesh.material.depthTest = false;
  const frontScene = new THREE.Scene();
  frontScene.add(front.mesh);
  const pass = new RenderPass(frontScene, camera);
  pass.clear = false;
  pass.enabled = false;
  const layers = [back, front];

  // The wind, from the hair's strand tips (setWindSource).
  const wind = { tips: [], ref: null, mean: new THREE.Vector3(), dev: 0, value: 0, primed: false };
  const _inv = new THREE.Matrix4(), _rot = new THREE.Matrix3(), _v = new THREE.Vector3(), _sum = new THREE.Vector3();

  /** The hair's Wind clip and the bone its strands ride on: the sparks follow the strand tips' sway. */
  function setWindSource(model, clip, ref) {
    if (!model || !clip) return;
    const nodes = new Set();
    for (const track of clip.tracks) {
      try {
        const { nodeName } = THREE.PropertyBinding.parseTrackName(track.name);
        const node = THREE.PropertyBinding.findNode(model, nodeName);
        if (node) nodes.add(node);
      } catch {}
    }
    // The tips: the animated bones with no animated bone below them.
    wind.tips = [...nodes].filter((n) => !n.children.some((c) => nodes.has(c)));
    wind.ref = ref || model;
    wind.primed = false;
  }

  function stepWind(dt) {
    if (!wind.tips.length || !wind.ref) return;
    // The tips' mean place in the head's frame (its look moves the hair too, which isn't wind) ...
    _inv.copy(wind.ref.matrixWorld).invert();
    _sum.set(0, 0, 0);
    for (const tip of wind.tips) _sum.add(_v.setFromMatrixPosition(tip.matrixWorld).applyMatrix4(_inv));
    _sum.multiplyScalar(1 / wind.tips.length);
    if (!wind.primed) { wind.mean.copy(_sum); wind.primed = true; }
    // ... against where they've been on average lately, turned back into the world: across the screen is the push.
    wind.mean.lerp(_sum, 1 - Math.exp(-dt / 3));
    _v.subVectors(_sum, wind.mean).applyMatrix3(_rot.setFromMatrix4(wind.ref.matrixWorld));
    const dx = _v.x;
    wind.dev += (Math.abs(dx) - wind.dev) * (1 - Math.exp(-dt / 4));
    const target = Math.max(-1, Math.min(1, dx / (2.2 * wind.dev + 1e-6)));
    wind.value += (target - wind.value) * (1 - Math.exp(-dt / 1.2)); // slow: a lean, not a flutter
  }

  let time = 0, shown = 0, level = 0;
  const _size = new THREE.Vector2();


  /**
   * Per frame.
   * @param {object} s
   * @param {number} s.dt          seconds since the last frame
   * @param {number} s.windSpeed   the wind's speed (the Wind clip's time scale, 1 at full)
   * @param {number} s.amount      how much they show, 0..1 (main.js: by section, calm), eased here
   * @param {number} [s.dim]       a further 0..1 applied at once (light mode's change: none are left once it's light)
   * @param {number} s.scroll      world units the page has moved (for the parallax)
   * @param {number} [s.shiftX]    world units the head has moved sideways (contact's turn): the sparks go with it
   * @param {number} [s.quality]   the scene's quality tier (0 best .. 3)
   */
  function update({ dt, windSpeed = 1, amount = 1, dim = 1, scroll = 0, shiftX = 0, quality = 0 }) {
    dt = Math.min(0.1, Math.max(0, dt || 0));
    // Eased, so a change of section or a light-mode switch fades them rather than cutting.
    shown += (amount - shown) * (1 - Math.exp(-dt / 0.6));
    if (Math.abs(shown - amount) < 0.002) shown = amount;
    level = shown * dim;
    const on = level > 0.004;
    back.mesh.visible = on;
    pass.enabled = on;
    if (!on) return;
    time += dt * windSpeed;
    stepWind(dt);
    const zoom = camera.zoom || 1;
    const viewW = (camera.right - camera.left) / zoom, viewH = (camera.top - camera.bottom) / zoom;
    // Their middle (where they gather, and the band outside which they fade) follows the head across.
    const cx = camera.position.x + (camera.left + camera.right) / 2 + shiftX;
    const cy = camera.position.y + (camera.top + camera.bottom) / 2;
    const px = viewH / Math.max(1, renderer.getDrawingBufferSize(_size).y);
    const keep = [1, 0.85, 0.7, 0.55][Math.max(0, Math.min(3, quality | 0))];
    for (const L of layers) {
      const u = L.uniforms;
      u.uTime.value = time;
      u.uWind.value = wind.value;
      u.uLift.value = scroll * L.look.lift;
      u.uCenter.value.set(cx, cy);
      u.uView.value.set(viewW, viewH);
      u.uPx.value = px;
      u.uOpacity.value = level * L.look.alpha;
      L.geo.instanceCount = Math.max(1, Math.round(L.n * keep));
    }
    {
      const depth = getDepthTarget();
      const u = front.uniforms;
      u.tDepth.value = depth ? depth.texture : null;
      u.uHasDepth.value = depth ? 1 : 0;
      u.uNear.value = camera.near; u.uFar.value = camera.far;
      u.uDist.value = camera.position.z - LOOK.front.z[0];
    }
  }

  /** Compiles both layers' shaders ahead of their first frame, and draws the front one once into the picture it will be in, as a
   *  Mac builds it again for that (35 ms with the back one's, in the middle of the intro). main.js, under the loading screen, where
   *  prewarmGlassHair() does the same for the back one. */
  function prewarm(picture) {
    try {
      const v = back.mesh.visible, target = renderer.getRenderTarget(), auto = renderer.autoClear;
      back.mesh.visible = true;
      renderer.compile(frontScene, camera);
      const s = new THREE.Scene();
      s.add(back.mesh);
      renderer.compile(s, camera);
      renderer.autoClear = false;
      renderer.setRenderTarget(picture);
      renderer.render(frontScene, camera);
      renderer.autoClear = auto;
      renderer.setRenderTarget(target);
      scene.add(back.mesh);
      back.mesh.visible = v;
    } catch {}
  }

  const api = { pass, backMesh: back.mesh, update, setWindSource, prewarm };
  // Console helper: window.__embers.status (how much shows, the wind, how many tips it reads).
  window.__embers = { get status() { return { shown: +level.toFixed(3), wind: +wind.value.toFixed(3), tips: wind.tips.length, time: +time.toFixed(2) }; } };
  return api;
}
