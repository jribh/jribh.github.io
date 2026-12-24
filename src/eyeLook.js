// The eyes' gaze: the glowing discs turn a little toward where the head is looking, as eyes do.
//
// The model's bones eyeAim.L/R (tools/head/migrations/21) pivot each disc about an eyeball's centre behind it. Their
// turn here is made of:
// - the cursor: the eyes keep part of its direction (AIM), so they still find it where the head may not turn
//   (sections 2-3 hold the head back) or when the head has turned as far as it can. They let go of a resting cursor
//   with the head (its attention, main.js), and come back to the middle as it comes back to rest;
// - the head's remaining turn (LEAD): eyes get there first. When the cursor jumps, they flick toward it and settle
//   back as the head catches up;
// - what the head does of itself (idleLife.js): the eyes look away and back, and hold still on the visitor while the
//   head shifts under them;
// - fixations: every second or so a tiny jump (a saccade, fast) near the target, as eyes never quite hold still;
// - a blink: they dip a little under the shut lids and come up with them.
// Reduced motion keeps the first two. Nothing moves until start() (after the intro).
//
// Cost: two bone rotations a frame on the CPU. The head is skinned on the GPU every frame anyway.
import * as THREE from 'three';

const MAX_YAW = THREE.MathUtils.degToRad(13);    // to either side
const MAX_PITCH = THREE.MathUtils.degToRad(5.5); // up or down: the lids leave less room
const AIM = 0.8;        // how far the eyes turn toward the cursor, of their reach: a little, the head does most of it
// The same with the iridescent light's eyes (alight all over, whitest where they look): they follow the cursor further.
const WIDE = { yaw: THREE.MathUtils.degToRad(20), pitch: THREE.MathUtils.degToRad(9), aim: 0.95 };
const LEAD = 0.5;       // × the head's remaining turn, in units of its reach
const PURSUIT = 9;      // 1/s: following the cursor
const SACCADE = 32;     // 1/s: a jump to a new fixation
const FIX = { x: 0.035, y: 0.04, hold: [0.5, 2.2] }; // fixations: their range, in units of the full turn, and how long each is held (s)
const BLINK_DIP = THREE.MathUtils.degToRad(1.3);

const rand = (a, b) => a + Math.random() * (b - a);
const mix = (a, b, k) => a + (b - a) * k;
const clamp1 = (v) => Math.max(-1, Math.min(1, v));

export function createEyeLook(model, { reducedMotion = false } = {}) {
  const bones = ['L', 'R'].map((s) => model.getObjectByName('eyeAim' + s) || model.getObjectByName('eyeAim.' + s));
  if (bones.some((b) => !b)) {
    return { update() {}, start() {}, rest() {}, down: 0 };
  }
  // Each bone's axes for "screen right" and "screen down" turns, from its rest pose: the model faces the camera
  // (+z), the character's left (+x) is screen right and +y is up.
  model.updateMatrixWorld(true);
  const rootInv = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const eyes = bones.map((bone) => {
    const toLocal = rootInv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())).invert();
    return {
      bone,
      q0: bone.quaternion.clone(),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(toLocal).normalize(),
      right: new THREE.Vector3(1, 0, 0).applyQuaternion(toLocal).normalize(),
    };
  });
  const qYaw = new THREE.Quaternion();
  const qPitch = new THREE.Quaternion();

  let started = false;
  const follow = { x: 0, y: 0 }; // the cursor's part, smoothed
  const fix = { x: 0, y: 0 };    // the fixation's part, smoothed
  const fixTo = { x: 0, y: 0 };
  let nextFix = rand(0.8, 2);
  let written = { x: NaN, y: NaN };
  let down = 0; // how far down they look, -1..1 (the lids go with them, headExpressions.js)
  const toward = (v) => Math.sin(clamp1(v) * Math.PI / 2); // easing into its reach

  function newFixation() {
    fixTo.x = rand(-FIX.x, FIX.x); fixTo.y = rand(-FIX.y, FIX.y);
    nextFix = rand(...FIX.hold);
  }

  // aim: the cursor's direction (as far as the head attends to it), lead: the head's remaining turn; both x right, y down, in units of the head's reach.
  // own: where the head looks of itself (idleLife.js: degrees right and up). blink: how shut the lids are (0..1).
  // wide: the iridescent light's share of the head, 0..1.
  function update(delta, { aim = null, lead = null, own = null, blink = 0 } = {}, wide = 0) {
    if (!started) return;
    const dt = Math.min(Math.max(delta || 0, 0), 0.1);
    const yaw = mix(MAX_YAW, WIDE.yaw, wide), pitch = mix(MAX_PITCH, WIDE.pitch, wide), far = mix(AIM, WIDE.aim, wide);
    const sx = MAX_YAW / yaw, sy = MAX_PITCH / pitch; // the lead and the fixations turn the eyes as far either way
    const tx = (aim ? far * toward(aim.x) : 0) + (lead ? LEAD * lead.x * sx : 0);
    const ty = (aim ? far * toward(aim.y) : 0) + (lead ? LEAD * lead.y * sy : 0);
    const kf = 1 - Math.exp(-PURSUIT * dt);
    follow.x += (tx - follow.x) * kf;
    follow.y += (ty - follow.y) * kf;
    if (!reducedMotion) {
      nextFix -= dt;
      if (nextFix <= 0) newFixation();
      const ks = 1 - Math.exp(-SACCADE * dt);
      fix.x += (fixTo.x - fix.x) * ks;
      fix.y += (fixTo.y - fix.y) * ks;
    }
    const ox = own ? THREE.MathUtils.degToRad(own.right) / yaw : 0, oy = own ? -THREE.MathUtils.degToRad(own.up) / pitch : 0;
    const x = clamp1(follow.x + fix.x * sx + ox) * yaw; // (rad)
    const y = clamp1(follow.y + fix.y * sy + oy) * pitch + (reducedMotion ? 0 : BLINK_DIP * blink);
    down = clamp1(y / MAX_PITCH);
    if (Math.abs(x - written.x) < 2e-5 && Math.abs(y - written.y) < 2e-5) return;
    written = { x, y };
    for (const e of eyes) {
      qYaw.setFromAxisAngle(e.up, x);
      qPitch.setFromAxisAngle(e.right, y);
      e.bone.quaternion.copy(e.q0).multiply(qYaw).multiply(qPitch);
    }
  }

  function start() { started = true; }

  /** The eyes straight ahead at once (the face rig takes them over, faceRigEditor.js). */
  function rest() {
    for (const o of [follow, fix, fixTo]) { o.x = 0; o.y = 0; }
    written = { x: NaN, y: NaN }; down = 0;
    for (const e of eyes) e.bone.quaternion.copy(e.q0);
  }

  window.__eyeLook = {
    get gaze() { return { x: THREE.MathUtils.radToDeg(written.x), y: THREE.MathUtils.radToDeg(written.y) }; }, // degrees, right and down
    get fixation() { return { ...fixTo }; },
  };

  return { update, start, rest, get down() { return down; } };
}
