// "What I craft" (section 4): its words as solid letters in the 3D scene, wound around the head in a tight
// spiral that turns on its own and speeds up with the scroll.
//
// Each letter is Anton (craftGlyphs.js), extruded deep and set flat on the side of an upright cylinder around the
// head, the way type is set around a column: the rows run on round the cylinder and drop one line per turn, so
// the words read on from one row to the next. The letters are in the scene itself, so the head and its hair hide
// the ones behind it, and the fluted glass (which stands behind the face in this section) takes the far side of
// the spiral, so the letters pass from crisp to reeded as they come round.
//
// One InstancedMesh per letter of the alphabet used: a couple of dozen draw calls for the hundred or so letters.
import * as THREE from 'three';
import { ANTON, ANTON_KERN } from './craftGlyphs.js';

const WORDS = ['MOBILE-FIRST', 'DESIGN SYSTEMS', 'DASHBOARDS', 'LANDING PAGES', 'BRANDS'];
const SEPARATOR = '+';

// Sizes in world units (the camera sees 32 units of height on desktop; the face is about 10 across, its front
// at z ≈ 9.5, the chin at y ≈ 10, the eyes at y ≈ 20, the top of the hair at y ≈ 30). Tilted forward, the spiral's
// near side crosses the mouth and chin, clear of the eyes, and its far side rises behind the hair, where strands
// pass in front of it.
const P = {
  text: WORDS.join(` ${SEPARATOR} `) + ` ${SEPARATOR} `,
  copies: 2,          // the text twice round: about 2.7 turns, so no two rows line up the same words
  radius: 12.8,       // the letters' front faces
  cap: 3.2,           // cap height
  depth: 0.6,         // extrusion, × cap
  bevel: 0.03,        // × cap
  lead: 1.0,          // rows this many caps apart
  tracking: 0.015,    // extra space between letters, × cap
  centerY: 16.5,      // the helix's middle
  axisZ: 0.6,         // the column's axis, front to back (the head's is about 0..2)
  tilt: 0.4,          // forward tilt of the column: its front dips, its back rises behind the head (radians)
  roll: -0.08,        // and a little to one side
  follow: 0.55,       // how much of the head's own turn the spiral takes
  spin: 0.22,         // rad/s, at rest
  scrollSpin: 1.25,   // rad/s more, per screen/s of scroll (main.js caps that at 2.5)
};

const font = new THREE.Font(ANTON);

// Normals smoothed across faces that meet at less than `angle`, kept sharp where they meet at more: the round
// letters' sides shade smoothly, their corners and the faces' edges stay crisp. (ExtrudeGeometry's own normals
// are flat per face.)
function creaseNormals(geo, angle = Math.PI / 5) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const faces = n / 3;
  const fn = new Float32Array(faces * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < faces; f++) {
    a.fromBufferAttribute(pos, f * 3); b.fromBufferAttribute(pos, f * 3 + 1); c.fromBufferAttribute(pos, f * 3 + 2);
    c.sub(b); a.sub(b); c.cross(a);
    const l = c.length() || 1;
    fn[f * 3] = c.x / l; fn[f * 3 + 1] = c.y / l; fn[f * 3 + 2] = c.z / l;
  }
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const byPos = new Map();
  for (let i = 0; i < n; i++) {
    const k = key(i);
    let list = byPos.get(k);
    if (!list) byPos.set(k, (list = []));
    list.push(Math.floor(i / 3));
  }
  const cos = Math.cos(angle);
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = Math.floor(i / 3);
    const fx = fn[f * 3], fy = fn[f * 3 + 1], fz = fn[f * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (const g of byPos.get(key(i))) {
      const gx = fn[g * 3], gy = fn[g * 3 + 1], gz = fn[g * 3 + 2];
      if (fx * gx + fy * gy + fz * gz >= cos) { sx += gx; sy += gy; sz += gz; }
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    out[i * 3] = sx / l; out[i * 3 + 1] = sy / l; out[i * 3 + 2] = sz / l;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/** One letter, centred on its advance and its cap height, its front face at z 0 and its depth behind (−z). */
function glyphGeometry(ch, P) {
  const cap = P.cap;
  const shapes = font.generateShapes(ch, cap);
  const bevel = P.bevel * cap;
  const depth = P.depth * cap;
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth, curveSegments: 5,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1,
  });
  const ha = (ANTON.glyphs[ch]?.ha || 500) * cap / 1000;
  geo.translate(-ha / 2, -cap / 2, -(depth + bevel));
  creaseNormals(geo);
  geo.deleteAttribute('uv');
  return geo;
}

/** The text along the helix: each letter's angle round the column (its advance's middle) and height, about the
 * helix's middle. */
function layout(P) {
  const cap = P.cap;
  const s = Array.from(P.text.repeat(P.copies));
  const letters = [];
  let x = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const g = ANTON.glyphs[ch];
    if (!g) continue;
    const ha = g.ha * cap / 1000;
    if (ch !== ' ') letters.push({ ch, theta: (x + ha / 2) / P.radius, accent: ch === SEPARATOR });
    x += ha + P.tracking * cap + ((ANTON_KERN[ch + (s[i + 1] || '')] || 0) * cap) / 1000;
  }
  const pitch = P.lead * cap;
  const drop = (pitch * x) / (2 * Math.PI * P.radius);
  for (const l of letters) l.y = drop / 2 - (pitch * l.theta) / (2 * Math.PI);
  return { letters };
}

// ---------------- The letters' surface ----------------
//
// Plaster, lit as the head is: a cool, pale light from above and the left (the face's blue-lilac highlights), the
// red of the key lights from below and the right, a cool rim where the surface turns away, and the room's dark
// wine in the shadows. Each letter darkens into its depth, so its sides read as cut deep, and letters on the far
// side of the column sit back into the room. Its own lighting rather than the scene's lights: those are set for the
// head's metal, and turned a matte surface white. While music plays, the red light beats with the scene's.
// Written as the scene's other materials come out of tone mapping (the picture has no further encoding).
const vert = /* glsl */`
  varying vec3 vN;
  varying vec3 vL;
  varying vec3 vTint;
  varying float vBack;
  uniform vec3 uAxis;     // the column's middle (world)
  uniform float uRadius;
  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    vec4 w = modelMatrix * p;
    vN = normalize(mat3(modelMatrix) * n);
    vL = position;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #else
      vTint = vec3(1.0);
    #endif
    vBack = clamp((uAxis.z - w.z) / uRadius * 0.5 + 0.5, 0.0, 1.0); // 0 front .. 1 back
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const frag = /* glsl */`
  varying vec3 vN;
  varying vec3 vL;
  varying vec3 vTint;
  varying float vBack;
  uniform vec3 uBase, uAmb, uKeyCol, uWarmCol, uRimCol;
  uniform vec3 uKeyDir, uWarmDir;
  uniform float uDepth, uCap, uPulse;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 N = normalize(vN);
    vec3 V = vec3(0.0, 0.0, 1.0);
    // Plaster: a soft mottle, fine pits, and a few hairline scratches, in the letter's own space.
    vec3 q = vL / uCap;
    float mottle = noise(q * 3.1) * 0.6 + noise(q * 7.3) * 0.4;
    float pits = smoothstep(0.75, 0.92, noise(q * 19.0));
    float scratch = smoothstep(0.93, 0.99, noise(vec3(q.x * 2.0 + q.y * 9.0, q.y * 1.5 - q.x * 0.7, q.z * 4.0) * 3.0));
    vec3 albedo = uBase * vTint * (0.93 + 0.08 * mottle) * (1.0 - 0.07 * pits) * (1.0 - 0.1 * scratch);
    // Cut deep: the sides darken from the face back into the letter.
    float into = clamp(-vL.z / uDepth, 0.0, 1.0);
    float ao = mix(1.0, 0.42, smoothstep(0.0, 1.0, into));
    float key = max(dot(N, uKeyDir), 0.0);
    float warm = max(dot(N, uWarmDir), 0.0);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float top = max(N.y, 0.0);
    vec3 light = uAmb + uKeyCol * key * (1.0 + 0.12 * uPulse) + uWarmCol * warm * warm * (1.0 + 0.5 * uPulse)
               + uRimCol * fres * (0.35 + 0.65 * top);
    vec3 col = albedo * light * ao;
    // A soft sheen on the bevels, where the face turns into the side.
    vec3 h = normalize(uKeyDir + V);
    col += uKeyCol * pow(max(dot(N, h), 0.0), 40.0) * 0.26 * (1.0 - into);
    // The far side of the column sits back in the room.
    col = mix(col, col * vec3(0.55, 0.38, 0.45), smoothstep(0.45, 1.0, vBack) * 0.75);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function makeMaterial() {
  const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    toneMapped: false,
    uniforms: {
      uAxis: { value: new THREE.Vector3() },
      uRadius: { value: 1 },
      uDepth: { value: 1 },
      uCap: { value: 1 },
      uPulse: { value: 0 },   // the red lights' beat with the music (main.js)
      uBase: { value: new THREE.Color(0xfbf2f2) },
      uAmb: { value: new THREE.Color(0x1a0710) },
      uKeyCol: { value: new THREE.Color(0xe6e0ff).multiplyScalar(1.55) },
      uKeyDir: { value: dir(-0.5, 0.6, 0.62) },
      uWarmCol: { value: new THREE.Color(0xff3420).multiplyScalar(0.9) },
      uWarmDir: { value: dir(0.7, -0.45, 0.25) },
      uRimCol: { value: new THREE.Color(0x8c8cff).multiplyScalar(0.5) },
    },
  });
}

/**
 * @param {object} o
 * @param {THREE.Object3D} o.parent         where the spiral lives (the scene, so it moves with it)
 * @param {() => (THREE.Bone|null)} o.getHeadBone  the bone the head turns on (main.js: Chin)
 */
export function createCraftSpiral({ parent, getHeadBone }) {
  const root = new THREE.Group();     // at the head's pivot; takes part of the head's turn
  root.name = 'CraftSpiral';
  const column = new THREE.Group();   // the column's middle and its tilt
  const spin = new THREE.Group();     // turns
  root.add(column);
  column.add(spin);
  parent.add(root);
  root.visible = false;

  const material = makeMaterial();
  const U = material.uniforms;

  U.uRadius.value = P.radius;
  U.uDepth.value = (P.depth + 2 * P.bevel) * P.cap;
  U.uCap.value = P.cap;

  // The letters, grouped by character: one instanced mesh each. The separators are tinted the site's red.
  const { letters } = layout(P);
  const byChar = new Map();
  letters.forEach((l, i) => {
    l.order = i / Math.max(1, letters.length - 1);
    if (!byChar.has(l.ch)) byChar.set(l.ch, []);
    byChar.get(l.ch).push(l);
  });
  const meshes = [];
  const plain = new THREE.Color(1, 1, 1), accent = new THREE.Color(0xff5a46);
  for (const [ch, list] of byChar) {
    const mesh = new THREE.InstancedMesh(glyphGeometry(ch, P), material, list.length);
    mesh.frustumCulled = false; // its bounds are one letter's, at the middle
    mesh.name = `CraftSpiral:${ch}`;
    list.forEach((l, k) => { l.mesh = mesh; l.index = k; mesh.setColorAt(k, l.accent ? accent : plain); });
    mesh.instanceColor.needsUpdate = true;
    spin.add(mesh);
    meshes.push(mesh);
  }

  // Each letter stands on the column at its angle; while the spiral builds (reveal < 1) the letters fold up into
  // place in reading order, each from lying flat outward (hinged at its foot) and a little small.
  const REVEAL_SPAN = 0.22; // share of the sequence one letter takes to stand up
  const m4 = new THREE.Matrix4(), mHinge = new THREE.Matrix4(), mTmp = new THREE.Matrix4(), q = new THREE.Quaternion();
  const pos = new THREE.Vector3(), scl = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);
  let placedReveal = 1;
  function placeLetters(reveal = 1) {
    placedReveal = reveal;
    const cap = P.cap, foot = -cap / 2;
    for (const l of letters) {
      let k = Math.max(0, Math.min(1, (reveal * (1 + REVEAL_SPAN) - l.order) / REVEAL_SPAN));
      k = 1 - Math.pow(1 - k, 3);
      q.setFromAxisAngle(yAxis, l.theta);
      pos.set(Math.sin(l.theta) * P.radius, l.y, Math.cos(l.theta) * P.radius);
      m4.compose(pos, q, scl);
      if (k < 1) {
        // Hinged at the foot of its face: rotate about the letter's own x axis through (0, foot, 0), and scale.
        const s = k <= 0 ? 0 : 0.45 + 0.55 * k;
        const a = (1 - k) * (Math.PI / 2);
        mHinge.makeTranslation(0, -foot, 0)
          .premultiply(mTmp.makeScale(s, s, s))
          .premultiply(mTmp.makeRotationX(a))
          .premultiply(mTmp.makeTranslation(0, foot, 0));
        m4.multiply(mHinge);
      }
      l.mesh.setMatrixAt(l.index, m4);
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  }

  placeLetters(1);

  // The head's turn, as a rotation of the world (its bone's world rotation against the same bone at rest),
  // followed with a little lag, so the spiral rides with the head rather than being bolted to it.
  const restLocal = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const qWorld = new THREE.Quaternion(), qRest = new THREE.Quaternion(), qDelta = new THREE.Quaternion();
  const qFollow = new THREE.Quaternion();
  const pivot = new THREE.Vector3();
  const ident = new THREE.Quaternion();
  let angle = 0, omega = 0;

  /**
   * Per frame.
   * @param {object} s
   * @param {boolean} s.visible
   * @param {number} s.dt            seconds
   * @param {number} [s.scrollVel]   screens per second, + down
   * @param {number} [s.reveal]      0..1: how much of the spiral has built
   * @param {number} [s.lift]        world units the column has risen (it leaves with the page)
   * @param {boolean} [s.still]      reduced motion: no turning
   * @param {number} [s.pulse]       0..~2: how far the scene's red lights are over their rest, with the music
   */
  function update({ visible, dt, scrollVel = 0, reveal = 1, lift = 0, still = false, pulse = 0 }) {
    root.visible = !!visible;
    if (!visible) return;
    const bone = getHeadBone();
    if (bone && bone.parent) {
      bone.getWorldPosition(pivot);
      parent.worldToLocal(pivot);
      bone.getWorldQuaternion(qWorld);
      bone.parent.getWorldQuaternion(qRest).multiply(restLocal);
      qDelta.copy(qWorld).multiply(qRest.invert());
      qFollow.slerp(qDelta, 1 - Math.exp(-dt / 0.18));
      root.position.copy(pivot);
      root.quaternion.copy(ident).slerp(qFollow, P.follow);
    }
    column.position.set(0, P.centerY + lift - root.position.y, P.axisZ - root.position.z);
    column.rotation.set(P.tilt, 0, P.roll);
    const target = still ? 0 : P.spin + P.scrollSpin * scrollVel;
    const tau = Math.abs(target) > Math.abs(omega) ? 0.25 : 1.1; // quick to pick up, slow to settle
    omega += (target - omega) * (1 - Math.exp(-dt / tau));
    angle -= omega * dt;
    spin.rotation.y = angle;
    if (Math.abs(reveal - placedReveal) > 1e-4) placeLetters(reveal);
    U.uPulse.value = pulse;
    column.updateMatrixWorld();
    column.getWorldPosition(U.uAxis.value);
  }

  return { update };
}
