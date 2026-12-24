// The face's controls: a layer over the head's face bones that moves them as a face does. Made for the face rig switch
// (faceRigEditor.js, temporary); loaded only once that is turned on.
//
// A control is a place on the face you can move (the inner end of a brow, the corner of the mouth), with two values,
// x and y: up is +y; +x is away from the middle of the face for the paired controls (so both sides take the same
// numbers), and screen right for the ones in the middle (gaze, lips, jaw, head). 1 is the most a real, expressive face
// does. What a control does is in faceRig.json, which Blender reads too (tools/head/facepose.py), so a pose looks the
// same in both:
// - effects: how far it takes each bone at 1, and how it turns it (the light only follows a bone's turn, not its move);
// - limits: how far it goes, past 1, before the face folds;
// - links: the other controls it brings along, as muscles do: a smile lifts the cheeks and the lower lids, a sneer
//   draws the brow down, the lids follow the gaze. A link adds its share to what the other control was set to;
// - follow: bones between the skull and the jaw (the mouth's corners, the cheeks), which take a share of the jaw's turn;
// - presets: ready-made expressions.
//
// Distances are in the model's units (the head is about 24 tall), in the face's own frame: x to the character's left
// (screen right), y up, z toward the viewer. They are written for the left side; the right mirrors them. The bones and
// the skin each holds are made in Blender (tools/head/migrations/26_face_rig.py, tools/head/face_weights.py).
//
// An expression is a set of values: { 'corner.L': [0.2, 0.7], ... }, only those that aren't at rest.
import * as THREE from 'three';
import { readPose } from './headExpressions.js';
import RIG from './faceRig.json';

const DEG = Math.PI / 180;

// at: where the handle sits on the face (x, y; the nearest skin in front). axes: what it can do. pair: one each side.
// tie: both sides' handles are one control (the eyes look the same way). The head (from the tip of the nose) is turned by
// main.js (headTurn), not by the bones here; its tilt has no handle of its own (Shift on the head's).
export const CONTROLS = RIG.controls;
export const PRESETS = RIG.presets;
const { limits: LIMITS, effects: EFFECTS, links: LINKS, follow: FOLLOW, lids: LIDS, seal: SEAL, gaze: GAZE, middle: MIDDLE } = RIG;
// Several controls can pull on one bone: past the most that one of them does, what they add up to gives way, to this
// much more at the end.
const OVER = 0.3;
export const HEAD_DEG = 25; // the head's unit (and the tilt's), in degrees

// Expressions kept before the face was rigged afresh (2026-12-23) were in other units: roughly what each value was, in
// today's. [out or right, in or left, up, down]
const FROM_OLD = {
  browIn: [0.5, 0.8, 0.4, 0.6], browMid: [0.75, 0.75, 0.47, 0.43], browOut: [0.6, 0.6, 0.55, 0.5], lidUp: [1, 1, 0.67, 1], lidLow: [1, 1, 2.2, 1.2],
  cheek: [0.45, 0.45, 0.5, 0.5], nostril: [1, 1, 0.5, 1], lip: [1, 1, 0.9, 1], corner: [0.86, 0.8, 0.9, 0.9], jaw: [0.8, 0.8, 1, 0.57],
};
export function fromOldRig(pose) {
  return Object.fromEntries(Object.entries(pose).map(([id, [x, y]]) => {
    const [xp, xn, yp, yn] = FROM_OLD[id.split('.')[0]] || [1, 1, 1, 1];
    return [id, [x * (x > 0 ? xp : xn), y * (y > 0 ? yp : yn)]];
  }));
}

const HEAD_MIDDLE = 4;   // how far back in the head its middle is (z), for which way a place on the face looks
const PLAY_REST = 0.35;  // s at rest before and after a look is played
const SPRING = 20;       // 1/s: the face follows the values on a critically damped spring (95% in about 0.25 s)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

/** Every control as a value has it: 'browIn.L', 'browIn.R', 'gaze', ... */
export const IDS = Object.entries(CONTROLS).flatMap(([name, c]) => (c.pair ? [name + '.L', name + '.R'] : [name]));
const nameOf = (id) => id.split('.')[0];
const sideOf = (id) => id.split('.')[1] || null;
export const axesOf = (id) => CONTROLS[nameOf(id)].axes;
export const otherSide = (id) => (sideOf(id) ? nameOf(id) + (sideOf(id) === 'L' ? '.R' : '.L') : null);
export const zeroPose = () => Object.fromEntries(IDS.map((id) => [id, [0, 0]]));

// The links between ids: { from, to, axis of each, by, when }.
const ID_LINKS = LINKS.flatMap((l) => {
  const [fn, fa] = l.from.split('.'), [tn, ta] = l.to.split('.');
  const base = { fa: fa === 'x' ? 0 : 1, ta: ta === 'x' ? 0 : 1, when: l.when };
  const fp = CONTROLS[fn].pair, tp = CONTROLS[tn].pair;
  if (fp && tp) return ['.L', '.R'].map((s) => ({ ...base, from: fn + s, to: tn + s, by: l.by }));
  if (!fp && tp) return ['.L', '.R'].map((s) => ({ ...base, from: fn, to: tn + s, by: l.sided && s === '.R' ? -l.by : l.by }));
  if (fp && !tp) return ['.L', '.R'].map((s) => ({ ...base, from: fn + s, to: tn, by: l.by / 2 }));
  return [{ ...base, from: fn, to: tn, by: l.by }];
});

// A control's limits on each half of its axes: [x+, x-, y+, y-].
const SPAN = Object.fromEntries(Object.entries(LIMITS).map(([n, l]) => [n, [l.out ?? l.right ?? 0, l.in ?? l.left ?? 0, l.up ?? 0, l.down ?? 0]]));
/** A value as shares of how far its control goes that way (-1..1 each). */
export function share(id, v) {
  const [xp, xn, yp, yn] = SPAN[nameOf(id)];
  const s = (a, p, n) => (a > 0 ? (p ? a / p : 0) : (n ? a / n : 0));
  return [s(v[0], xp, xn), s(v[1], yp, yn)];
}
/** ... and back. */
export function fromShare(id, v) {
  const [xp, xn, yp, yn] = SPAN[nameOf(id)];
  return [v[0] * (v[0] > 0 ? xp : xn), v[1] * (v[1] > 0 ? yp : yn)];
}
/** The edge of what a control allows, at an angle from its +x (limit() keeps values inside it). */
export function edgeOf(id, angle) {
  const x = Math.cos(angle), y = Math.sin(angle), r = Math.cbrt(Math.abs(x) ** 3 + Math.abs(y) ** 3);
  return fromShare(id, [x / r, y / r]);
}
/** Keeps a value within its control's limits (with two directions, a square with well rounded corners between them). */
export function limit(id, v) {
  let [x, y] = share(id, v);
  x = clamp(x, -1.5, 1.5); y = clamp(y, -1.5, 1.5);
  const r = Math.cbrt(Math.abs(x) ** 3 + Math.abs(y) ** 3);
  if (r > 1) { x /= r; y /= r; }
  return fromShare(id, [x, y]);
}

/** What the links add to a control, from what the others are set to. */
function pull(pose, id) {
  let x = 0, y = 0;
  for (const l of ID_LINKS) {
    if (l.to !== id) continue;
    const v = pose[l.from][l.fa];
    if ((l.when === '+' && v <= 0) || (l.when === '-' && v >= 0)) continue;
    if (l.ta === 0) x += v * l.by; else y += v * l.by;
  }
  return [x, y];
}

/** Where every control ends up: what it was set to, with the links, within its limits. */
export function settle(pose) {
  const out = {};
  for (const id of IDS) {
    const p = pull(pose, id);
    out[id] = limit(id, [pose[id][0] + p[0], pose[id][1] + p[1]]);
  }
  return out;
}

/** Sets a control so that it ends up at v whatever the links add, and returns the new pose. */
export function setTo(pose, id, v) {
  const to = limit(id, v), next = { ...pose };
  for (let i = 0; i < 2; i++) { // (twice: a control can pull on itself, as a frown draws the brows in)
    const p = pull(next, id);
    next[id] = [to[0] - p[0], to[1] - p[1]];
  }
  return next;
}

/** The controls that a control brings along. */
export const followers = (id) => [...new Set(ID_LINKS.filter((l) => l.from === id).map((l) => l.to))];

/**
 * @param {THREE.Object3D} model  the loaded head
 * @param {THREE.AnimationClip[]} clips  its animations (the blink's pose moves the lids)
 */
export function createFaceRig(model, clips, { handles = true } = {}) {
  let face = null;
  model.traverse((o) => { if (o.isSkinnedMesh && o.skeleton.bones.some((b) => b.name === 'lidUpInL') && (!face || o.geometry.attributes.position.count > face.geometry.attributes.position.count)) face = o; });
  const chin = model.getObjectByName('Chin');

  // The face's frame, from the pose the skin was bound in: `toFace` turns the Chin bone's frame into it; `unit` is the
  // bone's scale (one of its units in the model's).
  const chinIndex = face.skeleton.bones.indexOf(chin);
  const bind = new THREE.Matrix4().copy(face.skeleton.boneInverses[chinIndex]).invert();
  const toFace = new THREE.Quaternion();
  bind.decompose(new THREE.Vector3(), toFace, new THREE.Vector3());
  const fromFace = toFace.clone().invert();
  const unit = chin.getWorldScale(new THREE.Vector3()).x / model.getWorldScale(new THREE.Vector3()).x;
  const CHIN_AT = new THREE.Vector3(-0.36, 13.48, 2.33); // the bone's place, so positions read as in Blender's front view
  const faceToChin = (p) => p.clone().sub(CHIN_AT).applyQuaternion(fromFace).divideScalar(unit);
  const chinToFace = (p) => p.multiplyScalar(unit).applyQuaternion(toFace).add(CHIN_AT);
  const skeleton = face.skeleton;
  const jaw = model.getObjectByName('jaw');

  // ---- the bones a control moves
  const states = new Map();
  function stateOf(bone) {
    if (!states.has(bone)) {
      // local: takes the face's frame to the bone's parent's (the lower lip's and the chin's is the jaw)
      const local = bone.parent === jaw ? jaw.quaternion.clone().invert().multiply(fromFace) : fromFace;
      states.set(bone, { bone, local, follow: 0, p0: bone.position.clone(), q0: bone.quaternion.clone(), s0: bone.scale.clone(), most: 0, move: new THREE.Vector3(), turn: new THREE.Vector3(), poses: [] });
    }
    return states.get(bone);
  }
  stateOf(jaw); // (first, at rest: the others' frames are worked out from it)
  for (const [key, share] of Object.entries(FOLLOW)) for (const side of ['L', 'R']) stateOf(model.getObjectByName(key + side)).follow = share;
  const effects = {}; // id -> [ { axis, sign, state, move, turn } ]
  for (const id of IDS) {
    const name = nameOf(id);
    effects[id] = [];
    for (const [dir, map] of Object.entries(EFFECTS[name] || {})) {
      const axis = dir === 'up' || dir === 'down' ? 1 : 0, sign = dir === 'up' || dir === 'out' || dir === 'right' ? 1 : -1;
      const far = LIMITS[name][dir];
      for (const [key, e] of Object.entries(map)) {
        // A paired bone goes with its own side's control, or both do with one in the middle. (three drops the dots:
        // browIn.L is browInL.)
        const paired = !!model.getObjectByName(key + 'L');
        for (const side of paired ? (sideOf(id) ? [sideOf(id)] : ['L', 'R']) : ['']) {
          const bone = model.getObjectByName(key + side), m = side === 'R' ? -1 : 1;
          if (!bone) { console.warn('Face rig: no bone', key + side); continue; }
          const [x, y, z, rx = 0, ry = 0, rz = 0] = e;
          const state = stateOf(bone), move = new THREE.Vector3(x * m, y, z);
          state.most = Math.max(state.most, move.length() * far);
          effects[id].push({ axis, sign, state, move, turn: new THREE.Vector3(rx * DEG, ry * DEG * m, rz * DEG * m) });
        }
      }
    }
  }
  // The lids move on the blink's own pose, which keeps them on the eye. (Upper and lower apart.)
  const blink = readPose(model, THREE.AnimationClip.findByName(clips, 'Expr_Blink'));
  const lids = { L: { up: [], low: [] }, R: { up: [], low: [] } };
  for (const e of blink) lids[e.side][e.bone.name.startsWith('lidLo') ? 'low' : 'up'].push({ state: stateOf(e.bone), prop: e.prop, d: e.d });
  const eyes = ['L', 'R'].map((s) => stateOf(model.getObjectByName('eyeAim' + s)));
  const lips = [['lipUp', 'lipLow'], ['lipUpSideL', 'lipLowSideL'], ['lipUpSideR', 'lipLowSideR']].map((p) => p.map((n) => stateOf(model.getObjectByName(n))));

  /** Puts the bones where the controls (settled values) have them. */
  function apply(at) {
    for (const s of states.values()) { s.move.set(0, 0, 0); s.turn.set(0, 0, 0); s.poses.length = 0; }
    for (const id of IDS) {
      const v = at[id];
      for (const e of effects[id]) {
        const k = v[e.axis] * e.sign;
        if (k <= 0) continue;
        e.state.move.addScaledVector(e.move, k);
        e.state.turn.addScaledVector(e.turn, k);
      }
    }
    for (const side of ['L', 'R']) {
      const u = at['lidUp.' + side][1], l = at['lidLow.' + side][1];
      const shut = u < 0 ? -u : -u * LIDS.wider; // (above its rest: the blink played backwards)
      const c = clamp(shut, 0, 1);
      const low = c + (l > 0 ? l * LIDS.rise * (1 - c) : l * LIDS.droop); // the lower lid closes with it, and rises only into what is left open
      for (const e of lids[side].up) e.state.poses.push([e, shut]);
      for (const e of lids[side].low) e.state.poses.push([e, low]);
    }
    const g = at.gaze;
    for (const s of eyes) s.turn.set(-g[1] * (g[1] > 0 ? GAZE.up : GAZE.down) * DEG, g[0] * GAZE.x * DEG, 0);

    for (const s of states.values()) {
      const over = s.most ? s.move.length() / s.most - 1 : 0;
      if (over > 0) s.move.multiplyScalar((1 + OVER * Math.tanh(over / OVER)) / (1 + over));
    }
    const J = states.get(jaw);
    // The lips stay shut until something really parts them: the lower lip takes up a small opening.
    const drop = J.move.y - SEAL.lever[0] * Math.sin(J.turn.x) + SEAL.lever[1] * (1 - Math.cos(J.turn.x));
    for (const [upper, lower] of lips) {
      const gap = upper.move.y - lower.move.y - drop;
      if (gap <= 0 || gap >= SEAL.open) continue;
      const t = clamp((gap - SEAL.shut) / (SEAL.open - SEAL.shut), 0, 1);
      lower.move.y += SEAL.press * gap * (1 - t * t * (3 - 2 * t));
    }
    for (const s of states.values()) {
      s.bone.position.copy(s.p0).add(_v.copy(s.move).applyQuaternion(s.local).divideScalar(unit));
      s.bone.quaternion.copy(s.q0);
      if (turnOf(s.turn, 1, s.local)) s.bone.quaternion.premultiply(_q);
      if (s.follow) { // round the jaw's hinge, by its share of the jaw's own turn and move
        if (turnOf(J.turn, s.follow, s.local)) {
          s.bone.position.sub(J.p0).applyQuaternion(_q).add(J.p0);
          s.bone.quaternion.premultiply(_q);
        }
        s.bone.position.addScaledVector(_v.copy(J.move).applyQuaternion(s.local).divideScalar(unit), s.follow);
      }
      for (const [e, w] of s.poses) {
        if (e.prop === 'quaternion') s.bone.quaternion.multiply(_q.set(0, 0, 0, 1).slerp(e.d, w));
        else if (e.prop === 'position') s.bone.position.addScaledVector(e.d, w);
      }
    }
  }
  /** Sets _q to a share of a turn (its axis times its angle, in the face's frame), in a bone's parent's frame. */
  function turnOf(turn, share, local) {
    const a = turn.length();
    if (a * share < 1e-6) return false;
    _q.setFromAxisAngle(_v.copy(turn).divideScalar(a).applyQuaternion(local), a * share);
    return true;
  }

  function rest() {
    for (const s of states.values()) { s.bone.position.copy(s.p0); s.bone.quaternion.copy(s.q0); s.bone.scale.copy(s.s0); }
  }

  // ---- where the skin is
  // Each handle rides on the skin nearest its place (the gaze's on the eye): the bones that hold that point, its place
  // in each bone's frame and their shares.
  const anchors = {}, outward = {};
  if (handles) {
    const g = face.geometry, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
    const chinInverse = skeleton.boneInverses[chinIndex];
    const places = [];
    for (let i = 0; i < P.count; i++) places.push(chinToFace(_v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(chinInverse)).clone());
    const out = (id, x, z) => { outward[id] = new THREE.Vector3(x - MIDDLE, 0, z - HEAD_MIDDLE).normalize().applyQuaternion(fromFace); };
    for (const id of handleIds()) {
      const { name, side } = handleOf(id);
      const mid = MIDDLE, [x0, y] = CONTROLS[name].at;
      const x = side === 'R' ? 2 * mid - x0 : x0;
      if (name === 'gaze') {
        const eye = eyes[side === 'R' ? 1 : 0].bone;
        out(id, x, 9.5);
        // the disc's middle: straight ahead of the eye's pivot, at the glow's depth
        const world = faceToChin(_w.set(x, y, 9.5));
        anchors[id] = [{ bone: eye, w: 1, at: world.clone().applyMatrix4(_m.compose(eye.position, eye.quaternion, eye.scale).invert()) }];
        continue;
      }
      let best = -1, score = Infinity;
      for (let i = 0; i < places.length; i++) {
        const p = places[i];
        const s = Math.hypot(p.x - x, p.y - y) - p.z * 0.12;
        if (s < score) { score = s; best = i; }
      }
      out(id, places[best].x, places[best].z);
      _v.set(P.getX(best), P.getY(best), P.getZ(best));
      const held = ['getX', 'getY', 'getZ', 'getW'].map((get) => [I[get](best), W[get](best)]).filter(([, w]) => w > 0);
      const sum = held.reduce((t, [, w]) => t + w, 0); // (the weights are packed as whole numbers)
      anchors[id] = held.map(([b, w]) => ({ bone: skeleton.bones[b], w: w / sum, at: _v.clone().applyMatrix4(skeleton.boneInverses[b]) }));
    }
  }
  /** Where a handle is, in the Chin bone's frame, with the bones as they are now. */
  function anchorAt(handle, out) {
    out.set(0, 0, 0);
    for (const a of anchors[handle]) {
      _w.copy(a.at);
      for (let b = a.bone; b && b !== chin; b = b.parent) _w.applyMatrix4(_m.compose(b.position, b.quaternion, b.scale));
      out.addScaledVector(_w, a.w);
    }
    return out;
  }

  // ---- following the values
  let pose = zeroPose();      // what is asked for
  let to = settle(pose);      // ... with the links
  const at = zeroPose();      // where the face is
  const speed = zeroPose();
  let moving = false;
  let playing = null;         // a look being played: { t, in, hold, out, done }

  return {
    chin,
    /** The pose asked for. Setting one moves the face there (at once with { now: true }). */
    get pose() { return pose; },
    get settled() { return to; },
    set(next, { now = false } = {}) {
      pose = { ...zeroPose(), ...next };
      to = settle(pose);
      moving = true;
      if (now) for (const id of IDS) { at[id] = [...to[id]]; speed[id] = [0, 0]; }
    },
    /** Per frame: eases the face to its values and writes the bones. Returns whether it is still moving. */
    update(dt) {
      dt = clamp(dt || 0, 0, 0.05);
      if (playing) {
        // From rest to the pose, held, and back, as headExpressions.js plays its looks.
        const p = playing, t = (p.t += dt);
        const w = t < 0 ? 0 : t < p.in ? smooth(t / p.in) : t < p.in + p.hold ? 1 : 1 - smooth((t - p.in - p.hold) / Math.max(p.out, 1e-3));
        for (const id of IDS) { at[id] = [to[id][0] * w, to[id][1] * w]; speed[id] = [0, 0]; }
        apply(at);
        if (t >= p.in + p.hold + p.out + PLAY_REST) { playing = null; p.done?.(); }
        return true;
      }
      const e = Math.exp(-SPRING * dt);
      moving = false;
      for (const id of IDS) {
        for (let k = 0; k < 2; k++) {
          const j0 = at[id][k] - to[id][k], j1 = speed[id][k] + SPRING * j0;
          at[id][k] = to[id][k] + (j0 + j1 * dt) * e;
          speed[id][k] = (speed[id][k] - SPRING * j1 * dt) * e;
          if (Math.abs(j0) > 5e-4 || Math.abs(speed[id][k]) > 5e-3) moving = true;
          else { at[id][k] = to[id][k]; speed[id][k] = 0; }
        }
      }
      apply(at);
      return moving;
    },
    rest,
    /** Every bone the rig moves, with its place and turn at rest (p0, q0). */
    bones: [...states.values()],
    /** The head's turn that goes with the face now (degrees: right and up, and the crown's tilt to the right). */
    get headTurn() { const v = playing ? at : to; return { right: v.head[0] * HEAD_DEG, up: v.head[1] * HEAD_DEG, tilt: v.tilt[0] * HEAD_DEG }; },
    /** The Chin bone's matrix in its parent with the head turned as in a pose, on top of the scroll's own turn of it
        (base, degrees), as updateScrollLook in main.js turns it. */
    headMatrix(p, out, base) {
      const right = (p.head[0] * HEAD_DEG + base.right) * DEG, up = (p.head[1] * HEAD_DEG + base.up) * DEG, tilt = p.tilt[0] * HEAD_DEG * DEG;
      return out.compose(chin.position, _q.setFromEuler(_e.set(Math.PI / 2 - up, -right / 2.5 - tilt, -right)), chin.scale);
    },
    /** Plays the pose asked for from rest and back (seconds), then shows it again. */
    play(time, done) { playing = { t: -PLAY_REST, in: Math.max(time.in, 1e-3), hold: time.hold, out: time.out, done }; },
    /** Ends a look being played. */
    stop() { if (playing) { const { done } = playing; playing = null; done?.(); } },
    get playing() { return !!playing; },
    /** Where a handle is, in the Chin bone's frame (chin.matrixWorld takes it to the world), as the face is now. */
    handleAt: (handle, out) => anchorAt(handle, out),
    /** The way out of the face at a handle, from the middle of the head (in the Chin bone's frame, level). */
    outOf: (handle) => outward[handle],
    /** Where it would be with the face in each of these poses (settled values). The face itself doesn't change. */
    handleIn(handle, poses) {
      const out = poses.map((p) => { apply(p); return anchorAt(handle, new THREE.Vector3()); });
      apply(at);
      return out;
    },
  };
}

/**
 * Poses in the rig's controls, worked out once into what each bone does (its move and turn from rest, in its own frame),
 * as headExpressions.js reads the model's clips: { name: [{ bone, prop, d, side }] }. The mouth stays as shut as the pose
 * has it at any strength up to 1. The face is left at rest.
 */
export function bakePoses(model, clips, poses) {
  const rig = createFaceRig(model, clips, { handles: false });
  const out = {};
  for (const [name, pose] of Object.entries(poses)) {
    rig.set(pose, { now: true });
    rig.update(0);
    out[name] = [];
    // Only the rig's own bones: a look holds every bone listed here while it plays. When this went through the whole
    // model, rounding made 32 of the hair's bones count as turned, and they left the wind for their rest pose with
    // every blink and breath (a cut in the hair as each began and ended).
    for (const { bone: o, p0: p, q0: q } of rig.bones) {
      const side = /[a-z](L|R)$/.exec(o.name)?.[1] ?? null;
      const move = o.position.clone().sub(p), turn = q.clone().invert().multiply(o.quaternion);
      if (move.length() * o.parent.getWorldScale(_w).x > 1e-5) out[name].push({ bone: o, prop: 'position', d: move, side });
      // (the angle from the vector part: acos(w) turns a rounding error of 1e-8 into 1e-4 rad)
      if (2 * Math.hypot(turn.x, turn.y, turn.z) > 1e-4) out[name].push({ bone: o, prop: 'quaternion', d: turn, side });
    }
  }
  rig.rest();
  return out;
}

/** The handles: one for each control, and one on each eye for the gaze. */
export function handleIds() {
  return Object.entries(CONTROLS).filter(([, c]) => c.at).flatMap(([name, c]) => (c.pair || c.tie ? [name + '.L', name + '.R'] : [name]));
}
/** A handle's control: { id, name, side }. */
export function handleOf(handle) {
  const [name, side = null] = handle.split('.');
  return { id: CONTROLS[name].tie ? name : handle, name, side };
}
