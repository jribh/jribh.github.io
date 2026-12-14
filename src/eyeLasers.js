// Eye lasers. On screens 1–2, press anywhere that isn't a control and the head
// fires two beams from its eyes at the pointer; drag and they follow it, burning a trail that cools from
// ember to scorch and fades. As screen 3 arrives the whole thing dims away over a short stretch of scroll.
//
// Everything here is drawn in screen space, in a pass of its own after the glass and before the grain: the
// beams come toward the viewer, so nothing in the scene should cover them or bend them, and the grain on top
// keeps them in the same photograph. Their glow is shaped in the shaders, not by the scene's bloom, so it stays
// soft and even.
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';

// Beam sizes (sigmas, px) cold → hot: it starts as a thin thread and swells as it heats up.
const BEAM_CORE_PX = [1.0, 3.0];
const BEAM_GLOW_PX = [5.0, 16.5];
const TRAIL_SPACING_PX = 1.5; // a trail point every this many px along the (smoothed) path
const TRAIL_SIZE_PX = 11;
const TRAIL_MAX = 3200;
const EMBER_LIFE = 2.4;     // s: from white-hot through orange to a dim red that fades
const SCORCH_LIFE = 2.8;    // s: dark mark, fading
const ATTACK = 0.08, RELEASE = 0.28; // s: beams ignite / die
const FIRE_DELAY = 0.5; // s the button is held before the beams ignite (a quick click fires nothing)
const HEAT_UP = 0.6, COOL_DOWN = 0.3;  // s: from cold to full strength while held, and back
const TRAIL_MIN_HEAT = 0.45;           // the beam burns only once it's this hot

const INTERACTIVE = 'a, button, input, textarea, select, label, [role="button"], [contenteditable], #smooth-scroll-scrollbar, .site-rail, .bottom-bar, .side-nav, .project-overlay';

const beamVert = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const beamFrag = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uLen;       // px
  uniform float uHalf;      // px, half the quad's width
  uniform float uCore;
  uniform float uGlow;
  uniform float uIntensity;
  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uGlowColor;
  uniform float uHeat;      // 0 cold .. 1 hot (eased)
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    float d = (vUv.y - 0.5) * 2.0 * uHalf;   // px from the beam's axis
    float along = vUv.x * uLen;              // px from the eye
    // A living beam: the energy ripples along it and the halo breathes a little. Cold, it sputters; hot, it's
    // steady.
    float rippleAmt = mix(0.5, 0.16, uHeat);
    float ripple = 1.0 - rippleAmt + rippleAmt * noise(along / 26.0 - uTime * 22.0);
    ripple *= 1.0 - (1.0 - uHeat) * 0.35 * step(0.6, noise(uTime * 31.0));
    float breathe = 1.0 + 0.08 * sin(uTime * 37.0 + along * 0.02);
    float core = exp(-d * d / (2.0 * uCore * uCore));
    float glow = exp(-d * d / (2.0 * uGlow * uGlow * breathe));
    // Emerges from the eye over a few px, and thins a touch toward the target.
    float emerge = smoothstep(0.0, 10.0, along);
    float taper = mix(1.0, 0.75, vUv.x);
    vec3 col = uCoreColor * core * 0.95 + uGlowColor * glow * 0.3 * taper;
    gl_FragColor = vec4(col * uIntensity * ripple * emerge, 1.0);
  }
`;
const impactFrag = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uIntensity;
  uniform float uTime;
  uniform float uRadius;    // px, half the quad
  void main() {
    float r = length(vUv - 0.5) * 2.0 * uRadius;
    float flick = 0.85 + 0.15 * sin(uTime * 53.0) * sin(uTime * 31.0 + 1.3);
    float hot = exp(-r * r / (2.0 * 3.6 * 3.6));
    float blue = exp(-r * r / (2.0 * 11.0 * 11.0));
    float ember = exp(-r * r / (2.0 * 24.0 * 24.0));
    vec3 col = vec3(1.0, 0.97, 0.92) * hot * 1.2 + vec3(0.35, 0.5, 1.0) * blue * 0.35 + vec3(1.0, 0.42, 0.12) * ember * 0.28;
    gl_FragColor = vec4(col * uIntensity * flick, 1.0);
  }
`;
const trailVert = /* glsl */`
  attribute float aBirth;
  attribute float aSize;
  attribute float aHeat;
  uniform float uTime;
  uniform float uPx;        // framebuffer px per CSS px
  varying float vAge;
  varying float vHeat;
  void main() {
    vAge = uTime - aBirth;
    vHeat = aHeat;
    gl_PointSize = aSize * uPx;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const emberFrag = /* glsl */`
  precision highp float;
  varying float vAge;
  varying float vHeat;
  uniform float uLife;
  uniform float uIntensity;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-r * r * 3.2);
    float age = max(vAge, 0.0);
    float t = clamp(age / uLife, 0.0, 1.0);
    // Cooling: a white-hot flash, an orange glow, then a long dim red that fades out. Points overlap about
    // seven deep along a stroke, so each is faint on its own.
    float hot = exp(-age / 0.1);
    float warm = exp(-age / 0.42);
    float tail = pow(1.0 - t, 1.8);
    vec3 c = vec3(1.0, 0.86, 0.62) * hot * 0.17 + vec3(1.0, 0.36, 0.07) * warm * 0.105 + vec3(0.6, 0.09, 0.03) * tail * 0.04;
    gl_FragColor = vec4(c * a * vHeat * uIntensity, 1.0);
  }
`;
const scorchFrag = /* glsl */`
  precision highp float;
  varying float vAge;
  varying float vHeat;
  uniform float uLife;
  uniform float uIntensity;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.2, r);
    float t = clamp(vAge / uLife, 0.0, 1.0);
    // Darkens in as the ember cools, then fades.
    float k = smoothstep(0.0, 0.18, t) * pow(1.0 - t, 1.6);
    gl_FragColor = vec4(0.05, 0.025, 0.02, a * k * 0.15 * vHeat * uIntensity);
  }
`;

/**
 * @param {object} o
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {() => THREE.Camera} o.getCamera      the scene's camera
 * @param {() => THREE.Mesh[]} o.getEyes        the eye meshes
 * @param {() => number} o.getWeight            0..1: how much the feature is allowed here (scroll, intro)
 * @param {() => {x:number,y:number}} o.getCssSize
 */
export function createEyeLasers({ renderer, getCamera, getEyes, getWeight, getCssSize }) {
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  const pass = new RenderPass(scene, cam);
  pass.clear = false;
  pass.enabled = false;

  const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  const quad = new THREE.PlaneGeometry(1, 1);
  quad.translate(0.5, 0, 0); // x: 0 at the eye, 1 at the target

  const beams = [0, 1].map(() => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: beamVert, fragmentShader: beamFrag, ...additive,
      uniforms: {
        uLen: { value: 1 }, uHalf: { value: BEAM_GLOW_PX[1] * 3.2 }, uCore: { value: BEAM_CORE_PX[0] }, uGlow: { value: BEAM_GLOW_PX[0] },
        uIntensity: { value: 0 }, uTime: { value: 0 }, uHeat: { value: 0 },
        uCoreColor: { value: new THREE.Color(0.86, 0.91, 1.0) }, uGlowColor: { value: new THREE.Color(0.2, 0.42, 1.0) },
      },
    });
    const m = new THREE.Mesh(quad, mat);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });

  const impactMat = new THREE.ShaderMaterial({
    vertexShader: beamVert, fragmentShader: impactFrag, ...additive,
    uniforms: { uIntensity: { value: 0 }, uTime: { value: 0 }, uRadius: { value: 75 } },
  });
  const impact = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), impactMat);
  impact.frustumCulled = false;
  scene.add(impact);

  // Trail: a ring of points, drawn twice — dark scorch underneath, glowing ember on top.
  const tPos = new Float32Array(TRAIL_MAX * 3);
  const tBirth = new Float32Array(TRAIL_MAX).fill(-1e6);
  const tSize = new Float32Array(TRAIL_MAX);
  const tHeat = new Float32Array(TRAIL_MAX);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aBirth', new THREE.BufferAttribute(tBirth, 1).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aSize', new THREE.BufferAttribute(tSize, 1).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aHeat', new THREE.BufferAttribute(tHeat, 1).setUsage(THREE.DynamicDrawUsage));
  const trailUniforms = (life) => ({ uTime: { value: 0 }, uPx: { value: 1 }, uLife: { value: life }, uIntensity: { value: 1 } });
  const scorch = new THREE.Points(trailGeo, new THREE.ShaderMaterial({
    vertexShader: trailVert, fragmentShader: scorchFrag, uniforms: trailUniforms(SCORCH_LIFE),
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  const ember = new THREE.Points(trailGeo, new THREE.ShaderMaterial({
    vertexShader: trailVert, fragmentShader: emberFrag, uniforms: trailUniforms(EMBER_LIFE), ...additive,
  }));
  scorch.frustumCulled = ember.frustumCulled = false;
  scene.add(scorch, ember);
  let tHead = 0, lastTrailTime = 0, trailUntil = -1;
  // The trail follows a smoothed path: every pointer position the browser recorded (coalesced events, so a
  // fast drag isn't a few straight jumps), joined by quadratic curves through the midpoints between them.
  const pathQueue = [];
  let pathA = null, pathB = null; // the last two raw positions
  let carry = 0;                  // distance left over toward the next point

  // Eye centres: a few vertices of each eye, skinned each frame (the eyes move with the head).
  let eyeSamples = null;
  const v = new THREE.Vector3();
  // The model is quantized (gltfpack): positions can be normalized integers, which three r130's getX returns
  // raw, while the GPU sees them scaled to -1..1 or 0..1.
  const normScale = (attr) => {
    if (!attr.normalized) return 1;
    const a = attr.array;
    if (a instanceof Int8Array) return 1 / 127;
    if (a instanceof Uint8Array) return 1 / 255;
    if (a instanceof Int16Array) return 1 / 32767;
    if (a instanceof Uint16Array) return 1 / 65535;
    return 1;
  };
  const vertex = (mesh, i, out) => {
    const pos = mesh.geometry.attributes.position;
    return out.fromBufferAttribute(pos, i).multiplyScalar(normScale(pos));
  };
  // Skinning on the CPU, as the GPU does it. (SkinnedMesh.boneTransform in r130 reads the quantized skin
  // weights raw, 0–255 instead of 0–1.)
  const si = new THREE.Vector4(), sw = new THREE.Vector4(), base = new THREE.Vector3(), tmp = new THREE.Vector3(), mtx = new THREE.Matrix4();
  const skinned = (mesh, i, out) => {
    vertex(mesh, i, base);
    const g = mesh.geometry;
    if (!mesh.isSkinnedMesh || !g.attributes.skinIndex || !g.attributes.skinWeight) return out.copy(base);
    base.applyMatrix4(mesh.bindMatrix);
    si.fromBufferAttribute(g.attributes.skinIndex, i);
    sw.fromBufferAttribute(g.attributes.skinWeight, i);
    let total = 0;
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(k);
      if (!w) continue;
      const b = si.getComponent(k);
      mtx.multiplyMatrices(mesh.skeleton.bones[b].matrixWorld, mesh.skeleton.boneInverses[b]);
      out.addScaledVector(tmp.copy(base).applyMatrix4(mtx), w);
      total += w;
    }
    if (total > 0) out.divideScalar(total); else out.copy(base);
    return out.applyMatrix4(mesh.bindMatrixInverse);
  };
  const buildEyeSamples = () => {
    const pts = [];
    for (const mesh of getEyes()) {
      const pos = mesh.geometry?.attributes?.position;
      if (!pos) continue;
      for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 400))) pts.push({ mesh, i, x: vertex(mesh, i, v).x });
    }
    if (pts.length < 2) return null;
    // Two eyes: split the points at the median of their x in bind space, then keep a handful of each.
    const xs = pts.map((p) => p.x).sort((a, b) => a - b);
    const mid = xs[Math.floor(xs.length / 2)];
    const groups = [pts.filter((p) => p.x < mid), pts.filter((p) => p.x >= mid)];
    return groups.map((g) => g.filter((_, k) => k % Math.max(1, Math.floor(g.length / 10)) === 0).slice(0, 12));
  };
  const eyeScreen = (group, out) => {
    const camera = getCamera();
    const size = getCssSize();
    let x = 0, y = 0;
    for (const s of group) {
      skinned(s.mesh, s.i, v);
      v.applyMatrix4(s.mesh.matrixWorld).project(camera);
      x += (v.x * 0.5 + 0.5) * size.x;
      y += (v.y * 0.5 + 0.5) * size.y; // y up, like the laser camera
    }
    out.set(x / group.length, y / group.length);
    return out;
  };

  // Pointer
  let pressed = false;
  const pointer = new THREE.Vector2();
  let fire = 0;     // 0..1: the beam is lit (fast)
  let heat = 0;     // 0..1: how hot it has got (slow)
  let hot = 0;      // heat, eased
  let time = 0;
  let heldFor = 0;  // s the button has been down
  const toLocal = (e) => { const s = getCssSize(); pointer.set(e.clientX, s.y - e.clientY); };
  const queue = (e) => {
    const s = getCssSize();
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const c of (list.length ? list : [e])) pathQueue.push(new THREE.Vector2(c.clientX, s.y - c.clientY));
    if (pathQueue.length > 600) pathQueue.splice(0, pathQueue.length - 600);
  };
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType === 'touch' || getWeight() <= 0.01) return;
    if (window.__projectOverlayOpen || (e.target && e.target.closest && e.target.closest(INTERACTIVE))) return;
    pressed = true;
    toLocal(e);
    pathQueue.length = 0;
    pathA = pathB = null;
    carry = 0;
    // No text selection while firing. (Not preventDefault: that would also stop the mouse events the cursor
    // and the head's gaze follow, until the button is released.)
    document.documentElement.classList.add('is-firing');
    window.getSelection?.()?.removeAllRanges();
  });
  document.addEventListener('selectstart', (e) => { if (pressed) e.preventDefault(); });
  window.addEventListener('pointermove', (e) => { if (pressed) { toLocal(e); queue(e); } }, { passive: true });
  const release = () => { pressed = false; document.documentElement.classList.remove('is-firing'); };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);

  // Lays points evenly along the quadratic curve from p0 to p2 (control c).
  const q0 = new THREE.Vector2(), q1 = new THREE.Vector2();
  const layCurve = (p0, c, p2) => {
    const steps = Math.max(2, Math.ceil((p0.distanceTo(c) + c.distanceTo(p2)) / 0.75));
    q0.copy(p0);
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      q1.set(u * u * p0.x + 2 * u * t * c.x + t * t * p2.x, u * u * p0.y + 2 * u * t * c.y + t * t * p2.y);
      let d = q0.distanceTo(q1);
      while (carry + d >= TRAIL_SPACING_PX) {
        const f = (TRAIL_SPACING_PX - carry) / d;
        q0.lerp(q1, f);
        addTrailPoint(q0.x, q0.y, TRAIL_SIZE_PX);
        d = q0.distanceTo(q1);
        carry = 0;
      }
      carry += d;
      q0.copy(q1);
    }
  };
  const mid = (a, b) => new THREE.Vector2((a.x + b.x) / 2, (a.y + b.y) / 2);

  const addTrailPoint = (x, y, size) => {
    const i = tHead;
    tPos[i * 3] = x; tPos[i * 3 + 1] = y; tPos[i * 3 + 2] = 0;
    tBirth[i] = time;
    tSize[i] = size * (0.75 + 0.5 * hot);
    tHeat[i] = Math.min(1, (hot - TRAIL_MIN_HEAT) / (1 - TRAIL_MIN_HEAT) * 1.2 + 0.25);
    tHead = (tHead + 1) % TRAIL_MAX;
  };

  const eyeA = new THREE.Vector2(), eyeB = new THREE.Vector2();
  const placeBeam = (mesh, from, to, intensity) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    mesh.position.set(from.x, from.y, 0);
    mesh.rotation.z = Math.atan2(dy, dx);
    const half = mesh.material.uniforms.uHalf.value;
    mesh.scale.set(len, half * 2, 1);
    const u = mesh.material.uniforms;
    u.uLen.value = len;
    u.uIntensity.value = intensity;
    u.uTime.value = time;
    u.uHeat.value = hot;
    u.uCore.value = BEAM_CORE_PX[0] + (BEAM_CORE_PX[1] - BEAM_CORE_PX[0]) * hot;
    u.uGlow.value = BEAM_GLOW_PX[0] + (BEAM_GLOW_PX[1] - BEAM_GLOW_PX[0]) * hot;
    // Cold the core is blue; hot it's near white.
    u.uCoreColor.value.setRGB(0.42 + 0.5 * hot, 0.58 + 0.36 * hot, 1.0);
  };

  /** Per frame, before the composer renders. Returns how much the eyes should brighten (0..1). */
  function update(dt) {
    time += dt;
    const weight = Math.max(0, Math.min(1, getWeight()));
    if (pressed && weight <= 0.01) release();
    heldFor = pressed ? heldFor + dt : 0;
    const firing = pressed && heldFor >= FIRE_DELAY;
    const target = firing ? 1 : 0;
    const rate = dt / (target > fire ? ATTACK : RELEASE);
    fire += (target - fire) * Math.min(1, rate * 3);
    if (fire < 0.002 && !firing) fire = 0;
    // Heating: a steady climb while held, a quicker cool-down after; eased so it builds slowly at first.
    heat = Math.max(0, Math.min(1, heat + (firing ? dt / HEAT_UP : -dt / COOL_DOWN)));
    hot = heat * heat * (3 - 2 * heat);

    const live = fire * weight * (0.22 + 0.78 * hot);
    const trailLive = time < trailUntil;
    pass.enabled = live > 0 || trailLive;
    if (!pass.enabled) return 0;

    const size = getCssSize();
    cam.right = size.x; cam.top = size.y; cam.updateProjectionMatrix();

    if (!eyeSamples) eyeSamples = buildEyeSamples();
    const beamsOn = live > 0 && eyeSamples;
    beams.forEach((b) => { b.visible = !!beamsOn; });
    impact.visible = !!beamsOn;
    if (beamsOn) {
      eyeScreen(eyeSamples[0], eyeA);
      eyeScreen(eyeSamples[1], eyeB);
      placeBeam(beams[0], eyeA, pointer, live);
      placeBeam(beams[1], eyeB, pointer, live);
      impact.position.set(pointer.x, pointer.y, 0);
      impactMat.uniforms.uIntensity.value = fire * weight * hot;
      impactMat.uniforms.uTime.value = time;

      // Burn: points along the path since the last one, and a fresh one now and then while holding still.
      const burning = firing && fire > 0.6 && hot > TRAIL_MIN_HEAT;
      if (!burning) {
        // Not hot enough yet: follow the pointer without burning, so the trail starts where it is.
        pathQueue.length = 0;
        pathA = pathB = pointer.clone();
        carry = 0;
      } else {
        if (!pathA) { pathA = pointer.clone(); pathB = pointer.clone(); addTrailPoint(pointer.x, pointer.y, TRAIL_SIZE_PX); lastTrailTime = time; }
        if (pathQueue.length) {
          for (const p of pathQueue) {
            if (p.distanceToSquared(pathB) < 0.04) continue;
            layCurve(mid(pathA, pathB), pathB, mid(pathB, p));
            pathA = pathB;
            pathB = p;
          }
          pathQueue.length = 0;
          lastTrailTime = time;
        } else if (time - lastTrailTime > 0.07) {
          // Holding still: the spot keeps burning.
          addTrailPoint(pointer.x, pointer.y, TRAIL_SIZE_PX * 1.15);
          lastTrailTime = time;
        }
        trailUntil = time + Math.max(SCORCH_LIFE, EMBER_LIFE) + 0.1;
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.attributes.aBirth.needsUpdate = true;
        trailGeo.attributes.aSize.needsUpdate = true;
        trailGeo.attributes.aHeat.needsUpdate = true;
      }
    }
    // Point sizes are in framebuffer pixels.
    const px = renderer.getDrawingBufferSize(v2).x / Math.max(1, size.x);
    for (const p of [scorch, ember]) {
      p.material.uniforms.uTime.value = time;
      p.material.uniforms.uPx.value = px;
      p.material.uniforms.uIntensity.value = weight;
    }
    // The eyes brighten with the heat.
    return fire * weight * (0.3 + 0.7 * hot);
  }
  const v2 = new THREE.Vector2();

  // held: s the button has been down (0 when up; the face focuses from the press, before the beams ignite); hot: 0..1.
  return { pass, update, get firing() { return fire; }, get held() { return heldFor; }, get hot() { return hot; } };
}
