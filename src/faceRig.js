// The face's controls: a layer over the head's face bones that moves them as a face does. Made for the face rig switch
// (faceRigEditor.js, temporary); loaded only once that is turned on.
//
// A control is a place on the face you can move (the inner end of a brow, the corner of the mouth), with two values,
// x and y: up is +y; +x is away from the middle of the face for the paired controls (so both sides take the same
// numbers), and screen right for the ones in the middle (gaze, jaw, head). What a control does:
// - EFFECTS: how far it takes each bone at 1 (an everyday expression), its own most and its neighbours less, so skin
//   moves as one piece;
// - LIMITS: how far it goes, past 1: as far as this face can before its plates fold or part;
// - LINKS: the other controls it brings along, as muscles do: a smile lifts the cheeks and the lower lids, a sneer
//   draws the brow down, the lids follow the gaze. A link adds its share to what the other control was set to.
//
// Distances are in the model's units (the head is about 24 tall), in the face's own frame: x to the character's left
// (screen right), y up, z toward the viewer. They are written for the left side; the right mirrors them.
//
// An expression is a set of values: { 'corner.L': [0.2, 0.7], ... }, only those that aren't at rest.
//
// The mouth's corners have no bone in the model (they are held by the head's own), so createFaceRig makes two in the
// browser, mouthCornerL/R, and gives them the skin round the corners. The model's file is untouched: an expression that
// uses `corner` on the site needs those two bones added in Blender first (tools/head/migrations).
import * as THREE from 'three';
import { readPose } from './headExpressions.js';

const DEG = Math.PI / 180;

// at: where the handle sits on the face (x, y; the nearest skin in front). axes: what it can do. pair: one each side.
// tie: both sides' handles are one control (the eyes look the same way).
export const CONTROLS = {
  browIn: { label: 'Inner brow', pair: true, at: [0.95, 21.0], axes: 'xy' },
  browMid: { label: 'Brow', pair: true, at: [2.45, 21.35], axes: 'xy' },
  browOut: { label: 'Outer brow', pair: true, at: [3.75, 21.0], axes: 'xy' },
  lidUp: { label: 'Upper lid', pair: true, at: [1.95, 20.28], axes: 'y' },
  gaze: { label: 'Gaze', tie: true, at: [1.97, 19.81], axes: 'xy' },
  lidLow: { label: 'Lower lid', pair: true, at: [1.95, 19.25], axes: 'y' },
  cheek: { label: 'Cheek', pair: true, at: [3.45, 17.4], axes: 'xy' },
  nostril: { label: 'Nostril', pair: true, at: [1.05, 16.2], axes: 'xy' },
  lip: { label: 'Upper lip', at: [-0.48, 14.35], axes: 'xy' },
  corner: { label: 'Mouth corner', pair: true, at: [1.75, 14.05], axes: 'xy' },
  jaw: { label: 'Jaw', at: [-0.48, 11.6], axes: 'xy' },
  // The whole head, from the tip of the nose: main.js turns it (headTurn), not the bones here. The tilt has no handle of
  // its own (Shift on the head's).
  head: { label: 'Head', at: [-0.48, 16.9], axes: 'xy' },
  tilt: { label: 'Tilt', at: null, axes: 'x' },
};

// How far each control goes, in the units of EFFECTS (1 is an everyday expression; these are the far ends, just before
// the skin folds over itself or parts). down, in and left are the negative side.
const LIMITS = {
  browIn: { up: 3, down: 2.2, out: 5, in: 2.4 },
  browMid: { up: 2.9, down: 2.3, out: 4, in: 2.8 },
  browOut: { up: 2.9, down: 2.8, out: 4, in: 3 },
  lidUp: { up: 3, down: 1 }, // (1 is shut)
  gaze: { up: 2.4, down: 2.4, right: 2, left: 2 },
  lidLow: { up: 3.4, down: 2.4 },
  cheek: { up: 2.8, down: 3.2, out: 3, in: 2.2 },
  nostril: { up: 1.4, down: 2.8, out: 2.8, in: 2.6 },
  lip: { up: 3, down: 1.2, right: 1.8, left: 1.8 },
  corner: { up: 2.4, down: 2.6, out: 2.4, in: 2.3 },
  jaw: { up: 2, down: 3, right: 3.2, left: 3.2 },
  head: { up: 1.2, down: 1.2, right: 1.8, left: 1.8 },
  tilt: { right: 1, left: 1 },
};
// Several controls can pull on one bone: past the most that one of them does, what they add up to gives way, to this
// much more at the end.
const OVER = 0.3;
export const HEAD_DEG = 25; // the head's unit (and the tilt's), in degrees

// Per control and direction (up, down, out, in; right and left for the middle ones): bone -> [x, y, z] moved at 1, or
// { turn: [x, y, z] } in degrees about the bone's head. Brow and cheek skin is held about half by the head's own bone,
// so it moves about half of what is written here.
const EFFECTS = {
  browIn: {
    up: { 'browB.003': [0, 0.42, 0], 'browT.003': [0, 0.46, 0], 'browB.002': [0, 0.26, 0], 'browT.002': [0, 0.24, 0], forehead: [0, 0.34, 0], browLift: [0, 0.2, 0, { turn: [0, 0, -7] }] },
    down: { 'browB.003': [-0.08, -0.56, 0.08], 'browT.003': [-0.02, -0.52, 0.08], 'browB.002': [-0.04, -0.2, 0.04], 'browT.002': [-0.04, -0.18, 0.04], forehead: [0, -0.16, 0], browLift: [-0.04, -0.16, 0.02, { turn: [0, 0, 5] }], noseMid: [0, -0.2, 0.03] }, // (the nose's bridge comes down between them)
    in: { 'browB.003': [-0.18, 0, 0.06], 'browT.003': [-0.05, 0, 0.1], 'browB.002': [-0.14, 0, 0.02], 'browT.002': [-0.14, 0, 0.02], browLift: [-0.1, 0, 0] },
    out: { 'browB.003': [0.16, 0, 0], 'browT.003': [0.14, 0, 0], 'browB.002': [0.08, 0, 0], 'browT.002': [0.08, 0, 0] },
  },
  browMid: {
    up: { 'browB.002': [0, 0.56, 0], 'browT.002': [0, 0.56, 0], 'browB.001': [0, 0.5, 0], 'browT.001': [0, 0.46, 0], 'browB.003': [0, 0.08, 0], 'browT.003': [0, 0.08, 0], 'forehead.001': [0, 0.36, 0], forehead: [0, 0.1, 0], browLift: [0, 0.34, 0] },
    down: { 'browB.002': [0, -0.36, 0.03], 'browT.002': [0, -0.36, 0.03], 'browB.001': [0, -0.32, 0.02], 'browT.001': [0, -0.3, 0.02], 'forehead.001': [0, -0.16, 0], browLift: [0, -0.2, 0] },
    out: { 'browB.002': [0.34, 0, -0.06], 'browT.002': [0.34, 0, -0.06], 'browB.001': [0.24, 0, -0.08], 'browT.001': [0.24, 0, -0.08], 'browB.003': [0.16, 0, 0], browLift: [0.2, 0, 0] },
    in: { 'browB.002': [-0.34, 0, 0.06], 'browT.002': [-0.34, 0, 0.06], 'browB.001': [-0.26, 0, 0.08], 'browT.001': [-0.26, 0, 0.08], 'browB.003': [-0.14, 0, 0.02], browLift: [-0.18, 0, 0] },
  },
  browOut: {
    up: { browB: [0, 0.6, 0], browT: [0, 0.46, 0], 'browB.001': [0, 0.28, 0], 'browT.001': [0, 0.3, 0], 'forehead.002': [0, 0.24, 0], browLift: [0, 0.12, 0, { turn: [0, 0, 5] }] },
    down: { browB: [0, -0.4, 0], browT: [0, -0.3, 0], 'browB.001': [0, -0.2, 0], 'browT.001': [0, -0.2, 0], browLift: [0, -0.06, 0, { turn: [0, 0, -4] }] },
    out: { browB: [0.26, 0, -0.2], browT: [0.2, 0, -0.16], 'browB.001': [0.2, 0, -0.1], 'browT.001': [0.2, 0, -0.1] },
    in: { browB: [-0.34, 0, 0.2], browT: [-0.28, 0, 0.16], 'browB.001': [-0.26, 0, 0.1], 'browT.001': [-0.26, 0, 0.1] },
  },
  lidLow: { // (with the blink's own lower lid, apply())
    up: { lidB: [0, 0.2, 0.04], 'lidB.001': [0, 0.26, 0.05], 'lidB.002': [0, 0.3, 0.06], 'lidB.003': [0, 0.26, 0.05] },
    down: { 'lidB.001': [0, -0.16, 0], 'lidB.002': [0, -0.2, 0], 'lidB.003': [0, -0.16, 0] },
  },
  cheek: {
    up: { 'cheekB.001': [-0.05, 0.62, 0.26], cheekB: [0, 0.22, 0.12], 'cheekT.001': [0, 0.34, 0.08], cheekT: [0, 0.3, 0.05] },
    down: { 'cheekB.001': [0, -0.34, -0.06], cheekB: [0, -0.16, 0], 'cheekT.001': [0, -0.14, 0] },
    out: { 'cheekB.001': [0.34, 0, 0.3], cheekB: [0.3, 0, 0.3] }, // puffed
    in: { 'cheekB.001': [-0.26, 0, -0.36], cheekB: [-0.2, 0, -0.34] }, // drawn in
  },
  nostril: {
    up: { nostril: [0.03, 0.2, 0], noseSide: [0, 0.44, 0.1], noseMid: [0, 0.05, 0.03] },
    down: { nostril: [0, -0.1, 0] },
    out: { nostril: [0.2, 0.05, -0.02], noseSide: [0.08, 0.04, 0] }, // flared
    in: { nostril: [-0.1, 0, 0.01] },
  },
  corner: {
    up: { mouthCorner: [0.16, 0.62, -0.12], cheekB: [0.12, 0.34, 0.12] },
    down: { mouthCorner: [0.02, -0.52, -0.04], cheekB: [0, -0.26, 0] },
    out: { mouthCorner: [0.5, 0, -0.34], cheekB: [0.22, 0, 0.02] },
    in: { mouthCorner: [-0.42, 0, 0.16], cheekB: [-0.2, 0, 0.02] },
  },
  lip: {
    up: { lipUp: [0, 0.3, 0.06], 'nose.004': [0, 0.16, 0.02] },
    down: { lipUp: [0, -0.07, 0] }, // (it meets the lower lip)
    right: { lipUp: [0.34, 0, 0], 'nose.004': [0.16, 0, 0] },
    left: { lipUp: [-0.34, 0, 0], 'nose.004': [-0.16, 0, 0] },
  },
  jaw: {
    up: { jawOpen: [0, 0.05, 0.04] }, // clenched
    down: { jawOpen: [0, 0, 0, { turn: [6.5, 0, 0] }] },
    right: { jawOpen: [0.1, 0, 0, { turn: [0, 2.6, 0] }] },
    left: { jawOpen: [-0.1, 0, 0, { turn: [0, -2.6, 0] }] },
  },
};
// The names above, as the model has them. (three drops the dots: brow.B.L.003 is browBL003. side is L or R.)
const boneName = (key, side) => {
  if (key === 'noseSide') return 'nose' + side;
  if (key === 'noseMid') return 'nose';
  if (key === 'nose.004') return 'nose004';
  if (key === 'lipUp' || key === 'jawOpen') return key;
  const [base, n] = key.split('.');
  return base + side + (n || '');
};

// from: what moves; to: what comes along, by this much of it. when: '+' or '-', only for that half of `from`.
const LINKS = [
  // A brow is one muscle with two ends: its middle takes both along, an end draws the middle after it.
  { from: 'browMid.y', to: 'browIn.y', by: 0.55 },
  { from: 'browMid.y', to: 'browOut.y', by: 0.6 },
  { from: 'browIn.y', to: 'browMid.y', by: 0.3 },
  { from: 'browOut.y', to: 'browMid.y', by: 0.35 },
  { from: 'browIn.y', when: '-', to: 'browIn.x', by: 0.35 },     // a frown also draws the brows together
  { from: 'browMid.y', to: 'lidUp.y', when: '+', by: 0.3 },       // raised brows open the eyes
  { from: 'browIn.y', when: '-', to: 'lidUp.y', by: 0.12 },       // a frown weighs on the lids
  // The lids.
  { from: 'lidUp.y', when: '-', to: 'browMid.y', by: 0.1 },
  { from: 'gaze.y', when: '+', to: 'lidUp.y', by: 0.45 },         // the upper lid rides on the eye
  { from: 'gaze.y', when: '-', to: 'lidUp.y', by: 0.22 },
  { from: 'gaze.y', when: '-', to: 'lidLow.y', by: 0.4 },
  { from: 'cheek.y', when: '+', to: 'lidLow.y', by: 0.55 },       // a raised cheek pushes the lower lid up
  // The mouth and the nose.
  { from: 'corner.y', when: '+', to: 'cheek.y', by: 0.5 },
  { from: 'corner.y', when: '+', to: 'lidLow.y', by: 0.22 },
  { from: 'corner.y', when: '+', to: 'nostril.x', by: 0.25 },
  { from: 'corner.y', when: '-', to: 'cheek.y', by: 0.3 },
  { from: 'nostril.y', when: '+', to: 'lip.y', by: 0.25 },        // a sneer: lip, cheek, lower lid and brow
  { from: 'nostril.y', when: '+', to: 'cheek.y', by: 0.35 },
  { from: 'nostril.y', when: '+', to: 'lidLow.y', by: 0.2 },
  { from: 'nostril.y', when: '+', to: 'browIn.y', by: -0.4 },
  { from: 'lip.y', when: '+', to: 'nostril.y', by: 0.25 },
  { from: 'jaw.y', when: '-', to: 'corner.x', by: 0.3 },          // an open mouth narrows and its corners come down
  { from: 'jaw.y', when: '-', to: 'corner.y', by: 0.16 },
  { from: 'jaw.y', when: '-', to: 'cheek.y', by: 0.12 },
  { from: 'jaw.x', to: 'corner.x', by: 0.2, sided: true },        // (out on the side it goes to, in on the other)
];

const LID_WIDER = 0.2;   // the upper lid above its rest, as a share of a blink (played backwards)
const LID_DROOP = 0.5;   // the lower lid below its rest, likewise
const GAZE = { x: 20, up: 9, down: 9 }; // degrees
const CORNER = { at: [1.75, 14.05, 9.75], middle: -0.48, hold: 0.86, reach: [2.9, 2.7, 3.6] }; // the corner bones' skin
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
export function createFaceRig(model, clips) {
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

  addCornerBones();
  const skeleton = face.skeleton;

  // ---- the bones a control moves
  const states = new Map();
  function stateOf(bone) {
    if (!states.has(bone)) {
      states.set(bone, { bone, p0: bone.position.clone(), q0: bone.quaternion.clone(), s0: bone.scale.clone(), most: 0, move: new THREE.Vector3(), turn: new THREE.Vector3(), poses: [] });
    }
    return states.get(bone);
  }
  const effects = {}; // id -> [ { axis, sign, state, move, turn } ]
  for (const id of IDS) {
    const name = nameOf(id), side = sideOf(id) || 'L', m = sideOf(id) === 'R' ? -1 : 1;
    effects[id] = [];
    for (const [dir, map] of Object.entries(EFFECTS[name] || {})) {
      const axis = dir === 'up' || dir === 'down' ? 1 : 0, sign = dir === 'up' || dir === 'out' || dir === 'right' ? 1 : -1;
      const far = LIMITS[name][dir];
      for (const [key, e] of Object.entries(map)) {
        const bone = model.getObjectByName(boneName(key, side));
        if (!bone) { console.warn('Face rig: no bone', boneName(key, side)); continue; }
        const t = e[3]?.turn || [0, 0, 0];
        const state = stateOf(bone), move = new THREE.Vector3(e[0] * m, e[1], e[2]);
        state.most = Math.max(state.most, move.length() * far);
        effects[id].push({ axis, sign, state, move, turn: new THREE.Vector3(t[0] * DEG, t[1] * DEG * m, t[2] * DEG * m) });
      }
    }
  }
  // The lids move on the blink's own pose, which keeps them on the eye. (Upper and lower apart.)
  const blink = readPose(model, THREE.AnimationClip.findByName(clips, 'Expr_Blink'));
  const lids = { L: { up: [], low: [] }, R: { up: [], low: [] } };
  for (const e of blink) lids[e.side][e.bone.name.startsWith('lidLo') ? 'low' : 'up'].push({ state: stateOf(e.bone), prop: e.prop, d: e.d });
  const eyes = ['L', 'R'].map((s) => stateOf(model.getObjectByName('eyeAim' + s)));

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
      const shut = u < 0 ? -u : -u * LID_WIDER;
      const c = clamp(shut, 0, 1);
      const low = c + (l > 0 ? l * (1 - c) : l * LID_DROOP); // the lower lid closes with it, and rises only into what is left open
      for (const e of lids[side].up) e.state.poses.push([e, shut]);
      for (const e of lids[side].low) e.state.poses.push([e, low]);
    }
    const g = at.gaze;
    for (const s of eyes) s.turn.set(-g[1] * (g[1] > 0 ? GAZE.up : GAZE.down) * DEG, g[0] * GAZE.x * DEG, 0);

    for (const s of states.values()) {
      const over = s.most ? s.move.length() / s.most - 1 : 0;
      if (over > 0) s.move.multiplyScalar((1 + OVER * Math.tanh(over / OVER)) / (1 + over));
      s.bone.position.copy(s.p0).add(_v.copy(s.move).applyQuaternion(fromFace).divideScalar(unit));
      const a = s.turn.length();
      s.bone.quaternion.copy(s.q0);
      if (a > 1e-6) s.bone.quaternion.premultiply(_q.setFromAxisAngle(_v.copy(s.turn).divideScalar(a).applyQuaternion(fromFace), a));
      for (const [e, w] of s.poses) {
        if (e.prop === 'quaternion') s.bone.quaternion.multiply(_q.set(0, 0, 0, 1).slerp(e.d, w));
        else if (e.prop === 'position') s.bone.position.addScaledVector(e.d, w);
      }
    }
  }

  function rest() {
    for (const s of states.values()) { s.bone.position.copy(s.p0); s.bone.quaternion.copy(s.q0); s.bone.scale.copy(s.s0); }
  }

  // ---- the corners of the mouth
  // Two bones, and the skin round the corners given to them: how much depends only on where the skin is, so the two lips
  // move as one there and the mouth stays shut.
  function addCornerBones() {
    if (model.getObjectByName('mouthCornerL')) return;
    const g = face.geometry, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
    const n = P.count, count = face.skeleton.bones.length;
    const idx = new Uint16Array(n * 4), wgt = new Float32Array(n * 4);
    const bones = face.skeleton.bones.slice(), inverses = face.skeleton.boneInverses.map((b) => b.clone());
    const chinInverse = face.skeleton.boneInverses[chinIndex];
    const [cx, cy, cz] = CORNER.at, mid = CORNER.middle;
    for (const side of [1, -1]) {
      const bone = new THREE.Bone();
      bone.name = side > 0 ? 'mouthCornerL' : 'mouthCornerR';
      bone.position.copy(faceToChin(_w.set(mid + side * (cx - mid), cy, cz)));
      chin.add(bone);
      bones.push(bone);
      inverses.push(new THREE.Matrix4().makeTranslation(-bone.position.x, -bone.position.y, -bone.position.z).multiply(chinInverse));
    }
    for (let i = 0; i < n; i++) {
      let pairs = [];
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = W.array[(W.isInterleavedBufferAttribute ? W.data.stride * i + W.offset : 4 * i) + k];
        const b = I.array[(I.isInterleavedBufferAttribute ? I.data.stride * i + I.offset : 4 * i) + k];
        sum += w;
        if (w > 0) pairs.push([b, w]);
      }
      pairs = pairs.map(([b, w]) => [b, w / sum]);
      const p = chinToFace(_v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(chinInverse));
      const side = p.x >= mid ? 1 : -1, ax = Math.abs(p.x - mid);
      const [rx, ry, rz] = CORNER.reach;
      const inward = ax < cx - mid;
      const d = Math.hypot((ax - (cx - mid)) / (inward ? cx - mid : rx), (p.y - cy) / ry, (p.z - cz) / rz);
      const c = CORNER.hold * smooth(1 - d);
      if (c > 0.002) {
        if (pairs.length === 4) { // room for the corner: the least of the four goes
          pairs.sort((a, b) => b[1] - a[1]);
          const gone = pairs.pop()[1];
          pairs = pairs.map(([b, w]) => [b, w / (1 - gone)]);
        }
        pairs = pairs.map(([b, w]) => [b, w * (1 - c)]);
        pairs.push([side > 0 ? count : count + 1, c]);
      }
      pairs.forEach(([b, w], k) => { idx[i * 4 + k] = b; wgt[i * 4 + k] = w; });
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4));
    model.updateMatrixWorld(true);
    face.bind(new THREE.Skeleton(bones, inverses), face.bindMatrix);
  }

  // ---- where the skin is
  // Each handle rides on the skin nearest its place (the gaze's on the eye): the bones that hold that point, its place
  // in each bone's frame and their shares.
  const anchors = {}, outward = {};
  {
    const g = face.geometry, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
    const chinInverse = skeleton.boneInverses[chinIndex];
    const places = [];
    for (let i = 0; i < P.count; i++) places.push(chinToFace(_v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(chinInverse)).clone());
    const out = (id, x, z) => { outward[id] = new THREE.Vector3(x - CORNER.middle, 0, z - HEAD_MIDDLE).normalize().applyQuaternion(fromFace); };
    for (const id of handleIds()) {
      const { name, side } = handleOf(id);
      const mid = CORNER.middle, [x0, y] = CONTROLS[name].at;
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
      anchors[id] = [];
      for (let k = 0; k < 4; k++) {
        const w = W.array[best * 4 + k], b = I.array[best * 4 + k];
        if (w > 0) anchors[id].push({ bone: skeleton.bones[b], w, at: _v.clone().applyMatrix4(skeleton.boneInverses[b]) });
      }
    }
  }
  /** Where a handle is, in the Chin bone's frame, with the bones as they are now. */
  function anchorAt(handle, out) {
    out.set(0, 0, 0);
    for (const a of anchors[handle]) {
      _w.copy(a.at);
      if (a.bone !== chin) _w.applyMatrix4(_m.compose(a.bone.position, a.bone.quaternion, a.bone.scale));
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
    /** The head's turn that goes with the face now (degrees: right and up, and the crown's tilt to the right). */
    get headTurn() { const v = playing ? at : to; return { right: v.head[0] * HEAD_DEG, up: v.head[1] * HEAD_DEG, tilt: v.tilt[0] * HEAD_DEG }; },
    /** The Chin bone's matrix in its parent with the head turned as in a pose (updateScrollLook in main.js turns it so). */
    headMatrix(p, out) {
      const right = p.head[0] * HEAD_DEG * DEG, up = p.head[1] * HEAD_DEG * DEG, tilt = p.tilt[0] * HEAD_DEG * DEG;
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

/** The handles: one for each control, and one on each eye for the gaze. */
export function handleIds() {
  return Object.entries(CONTROLS).filter(([, c]) => c.at).flatMap(([name, c]) => (c.pair || c.tie ? [name + '.L', name + '.R'] : [name]));
}
/** A handle's control: { id, name, side }. */
export function handleOf(handle) {
  const [name, side = null] = handle.split('.');
  return { id: CONTROLS[name].tie ? name : handle, name, side };
}
