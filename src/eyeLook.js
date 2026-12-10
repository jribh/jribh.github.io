// The eyes' gaze: the glowing discs turn a little toward where the head is looking, as eyes do.
//
// The model's bones eyeAim.L/R (tools/head/migrations/21) pivot each disc about an eyeball's centre behind it. Their
// turn here is made of:
// - the cursor: the eyes keep part of its direction (AIM), so they still find it where the head may not turn
//   (sections 2-3 hold the head back) or when the head has turned as far as it can;
// - the head's remaining turn (LEAD): eyes get there first. When the cursor jumps, they flick toward it and settle
//   back as the head catches up;
// - fixations: now and then the gaze jumps (a saccade, fast) to a new point near the target and holds it. Tiny
//   while the cursor moves; wider while it rests or on touch devices (the eyes look about), sometimes back to the
//   middle.
// Reduced motion keeps the first two and drops the fixations. Nothing moves until start() (after the intro).
//
// Cost: two bone rotations a frame on the CPU. The head is skinned on the GPU every frame anyway.
import * as THREE from 'three';

const MAX_YAW = THREE.MathUtils.degToRad(9);     // to either side
const MAX_PITCH = THREE.MathUtils.degToRad(4.5); // up or down: the lids cover most of the disc's height
const AIM = 0.4;        // share of the cursor's direction the eyes keep (in units of the head's reach)
const LEAD = 1.6;       // × the head's remaining turn, in the same units
const PURSUIT = 12;     // 1/s: following the cursor
const SACCADE = 32;     // 1/s: a jump to a new fixation
// Fixations: [range x, range y] in units of the full turn, and how long each is held (s).
const FIX_ACTIVE = { x: 0.06, y: 0.05, hold: [0.5, 1.8] };
const FIX_IDLE = { x: 0.5, y: 0.3, hold: [0.7, 2.8], centre: 0.35 };

const rand = (a, b) => a + Math.random() * (b - a);
const clamp1 = (v) => Math.max(-1, Math.min(1, v));

export function createEyeLook(model, { reducedMotion = false } = {}) {
  const bones = ['L', 'R'].map((s) => model.getObjectByName('eyeAim' + s) || model.getObjectByName('eyeAim.' + s));
  if (bones.some((b) => !b)) {
    return { update() {}, start() {} };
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

  function newFixation(idle) {
    const f = idle ? FIX_IDLE : FIX_ACTIVE;
    if (idle && Math.random() < f.centre) { fixTo.x = 0; fixTo.y = 0; }
    else { fixTo.x = rand(-f.x, f.x); fixTo.y = rand(-f.y, f.y); }
    nextFix = rand(f.hold[0], f.hold[1]);
  }

  // aim: the cursor's direction, lead: the head's remaining turn; both x right, y down, in units of the head's reach.
  // idle: no cursor to follow (it rests, or a touch device).
  function update(delta, { aim = null, lead = null, idle = true } = {}) {
    if (!started) return;
    const dt = Math.min(Math.max(delta || 0, 0), 0.1);
    const tx = (aim ? AIM * aim.x : 0) + (lead ? LEAD * lead.x : 0);
    const ty = (aim ? AIM * aim.y : 0) + (lead ? LEAD * lead.y : 0);
    const kf = 1 - Math.exp(-PURSUIT * dt);
    follow.x += (tx - follow.x) * kf;
    follow.y += (ty - follow.y) * kf;
    if (!reducedMotion) {
      nextFix -= dt;
      if (nextFix <= 0) newFixation(idle);
      const ks = 1 - Math.exp(-SACCADE * dt);
      fix.x += (fixTo.x - fix.x) * ks;
      fix.y += (fixTo.y - fix.y) * ks;
    }
    const x = clamp1(follow.x + fix.x);
    const y = clamp1(follow.y + fix.y);
    if (Math.abs(x - written.x) < 1e-4 && Math.abs(y - written.y) < 1e-4) return;
    written = { x, y };
    for (const e of eyes) {
      qYaw.setFromAxisAngle(e.up, x * MAX_YAW);
      qPitch.setFromAxisAngle(e.right, y * MAX_PITCH);
      e.bone.quaternion.copy(e.q0).multiply(qYaw).multiply(qPitch);
    }
  }

  function start() { started = true; }

  window.__eyeLook = {
    get gaze() { return { ...written }; },
    get fixation() { return { ...fixTo }; },
  };

  return { update, start };
}
