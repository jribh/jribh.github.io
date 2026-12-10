// The head's expressions: raised brows (both, or one; the forehead rides up with them), blinks and a slight parting of
// the lips, now and then while the page is open; and the nostrils, flaring a little with each breath (breathe()).
//
// The poses are authored in Blender (blender_head/head_v2.blend, built by tools/head): each Expr_* clip holds a
// rest key and the full expression. Here a pose is the difference between the two, per bone, added on top of the
// rest pose at any strength, so expressions can overlap (a blink during a brow raise). Only face bones move: Neck, Chin
// and Head stay main.js's (the look and the breathing).
//
// Cost: none while the face is at rest (between breaths' flares too). While an expression plays, a few dozen bone transforms per frame on the
// CPU; the face is skinned on the GPU every frame anyway, so the GPU does the same work as before.
import * as THREE from 'three';

const DRIVEN_ELSEWHERE = new Set(['Neck', 'Chin', 'Head']);

const smooth = (x) => x * x * (3 - 2 * x);
const easeIn = (x) => x * x;
const easeOut = (x) => 1 - (1 - x) * (1 - x);

// Looks: which clip, which side (both by default), timing in seconds, strength (1 = as authored).
const LOOKS = {
  browsUp: { clip: 'Expr_BrowsUp', attack: 0.3, hold: 0.8, release: 0.6, strength: 0.9 },
  browL: { clip: 'Expr_BrowsUp', side: 'L', attack: 0.32, hold: 1.1, release: 0.65, strength: 1 },
  browR: { clip: 'Expr_BrowsUp', side: 'R', attack: 0.32, hold: 1.1, release: 0.65, strength: 1 },
  blink: { clip: 'Expr_Blink', attack: 0.075, hold: 0.04, release: 0.14, strength: 1, easeA: easeIn, easeR: easeOut },
  // The lips part a little (the jaw drops a hair, the upper lip lifts) and close again, unhurried.
  lipsPart: { clip: 'Expr_LipsPart', attack: 0.7, hold: 0.8, release: 0.8, strength: 0.5 },
};

// Now and then, while idle: [look, chance]. No parting of the lips in light mode (update's light).
const IDLE = [['browsUp', 0.34], ['browL', 0.23], ['browR', 0.23], ['lipsPart', 0.2]];

const rand = (a, b) => a + Math.random() * (b - a);
const _dq = new THREE.Quaternion();

function readPose(model, clip) {
  const entries = [];
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf('.');
    const nodeName = track.name.slice(0, dot);
    const prop = track.name.slice(dot + 1);
    if (DRIVEN_ELSEWHERE.has(nodeName)) continue;
    const bone = model.getObjectByName(nodeName);
    if (!bone || !['position', 'quaternion', 'scale'].includes(prop)) continue;
    const size = prop === 'quaternion' ? 4 : 3;
    const v = track.values;
    const stride = v.length / track.times.length; // 3x size for cubic splines (in-tangent, value, out-tangent)
    const at = stride === size ? 0 : size;
    const first = Array.from(v.slice(at, at + size));
    const last = Array.from(v.slice(v.length - stride + at, v.length - stride + at + size));
    let d;
    if (prop === 'quaternion') {
      const q0 = new THREE.Quaternion().fromArray(first).normalize();
      const q1 = new THREE.Quaternion().fromArray(last).normalize();
      d = q0.invert().multiply(q1); // in the bone's own frame, as Blender's pose rotation
    } else if (prop === 'position') {
      d = new THREE.Vector3().fromArray(last).sub(new THREE.Vector3().fromArray(first));
    } else {
      d = new THREE.Vector3().fromArray(last).divide(new THREE.Vector3().fromArray(first));
    }
    entries.push({ bone, prop, d, side: null });
  }
  // Sides from where the bones sit: the character's left is +x, as in Blender.
  const xs = entries.map((e) => e.bone.getWorldPosition(new THREE.Vector3()).x);
  const mid = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  entries.forEach((e, i) => { e.side = Math.abs(xs[i] - mid) < 1e-4 ? null : (xs[i] > mid ? 'L' : 'R'); });
  return entries;
}

export function createHeadExpressions(model, clips, { reducedMotion = false } = {}) {
  model.updateMatrixWorld(true); // readPose places the bones
  const poses = {};
  for (const clip of clips) if (clip.name.startsWith('Expr_')) poses[clip.name] = readPose(model, clip);

  // Every bone some pose moves, with its rest transform and this frame's sum.
  const bones = new Map();
  for (const entries of Object.values(poses)) {
    for (const e of entries) {
      if (!bones.has(e.bone)) {
        bones.set(e.bone, {
          bone: e.bone,
          p0: e.bone.position.clone(), q0: e.bone.quaternion.clone(), s0: e.bone.scale.clone(),
          p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(),
        });
      }
      e.state = bones.get(e.bone);
    }
  }

  const active = []; // { look, entries, t, attack, hold, release, strength }
  let started = false;
  let autoOn = true; // blinks and the idle looks (__headExpr.auto(false) holds them, for tests)
  const idleOn = !reducedMotion;
  let dirty = false;
  let nextBlink = rand(2.5, 4.5);
  let nextIdle = rand(5, 8);
  let lastIdle = null;
  const pending = []; // [delay, look, opts]

  function play(name, opts = {}) {
    const look = LOOKS[name];
    if (!look || !poses[look.clip]) return false;
    const side = opts.side ?? look.side ?? null;
    active.push({
      name,
      entries: side ? poses[look.clip].filter((e) => e.side === side) : poses[look.clip],
      t: 0,
      attack: opts.attack ?? look.attack,
      hold: opts.hold ?? look.hold,
      release: opts.release ?? look.release,
      strength: opts.strength ?? look.strength,
      easeA: look.easeA || smooth,
      easeR: look.easeR || smooth,
    });
    return true;
  }

  function weight(a) {
    const { t, attack, hold, release, strength } = a;
    if (t < attack) return strength * a.easeA(t / attack);
    if (t < attack + hold) return strength;
    const r = (t - attack - hold) / release;
    return r >= 1 ? 0 : strength * (1 - a.easeR(r));
  }

  const busy = () => active.some((a) => a.name !== 'blink');

  function schedule(dt, eyesBusy, light) {
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i][0] -= dt;
      if (pending[i][0] <= 0) { play(pending[i][1], pending[i][2]); pending.splice(i, 1); }
    }
    nextBlink -= dt;
    if (nextBlink <= 0) {
      if (!eyesBusy && !active.some((a) => a.name === 'blink')) {
        play('blink');
        if (Math.random() < 0.1) pending.push([0.32, 'blink']); // now and then a double blink
      }
      nextBlink = rand(4.5, 10);
    }
    if (!idleOn) return;
    nextIdle -= dt;
    if (nextIdle <= 0) {
      if (!busy()) {
        const looks = light ? IDLE.filter(([n]) => n !== 'lipsPart') : IDLE;
        const total = looks.reduce((sum, [, p]) => sum + p, 0);
        let pick = null;
        for (let tries = 0; tries < 4 && (!pick || pick === lastIdle); tries++) {
          let r = Math.random() * total;
          pick = looks[looks.length - 1][0];
          for (const [n, p] of looks) { if ((r -= p) < 0) { pick = n; break; } }
        }
        play(pick, { strength: LOOKS[pick].strength * rand(0.8, 1.05), hold: LOOKS[pick].hold * rand(0.8, 1.3) });
        lastIdle = pick;
      }
      nextIdle = rand(7, 14);
    }
  }

  // The nostrils with the breath (Expr_NostrilFlare), from main.js's breathing phase. The chin's breathing tilt is
  // sin(phase), and a negative tilt raises the head (as the cursor above the middle does): the head rises as it
  // breathes in. So the wings open as the head rises, are widest at its top (sin = -1), and close as it comes down
  // through the exhale, shut at its lowest. Each breath is a little different: its depth (now and then a deeper one)
  // and a slight lean to one side.
  const flare = poses.Expr_NostrilFlare || null;
  const flareL = flare ? flare.filter((e) => e.side === 'L') : [];
  const flareR = flare ? flare.filter((e) => e.side === 'R') : [];
  let breathCycle = null, breathAmp = 0.8, breathAsym = 0;
  let flareW = 0;
  function breathe(phase, gain = 1) {
    if (!flare || reducedMotion) { flareW = 0; return; }
    const cycle = Math.floor((phase - Math.PI / 2) / (2 * Math.PI)); // a new breath at the head's lowest (no flare then)
    if (cycle !== breathCycle) {
      breathCycle = cycle;
      breathAmp = Math.random() < 0.12 ? rand(1.1, 1.35) : rand(0.5, 0.95);
      breathAsym = rand(-0.12, 0.12);
    }
    const f = (1 - Math.sin(phase)) / 2; // the head's height through the breath: 0 at its lowest, 1 at its highest
    flareW = Math.max(0, gain) * breathAmp * smooth(f);
  }

  function update(delta, { eyesBusy = false, light = false } = {}) {
    const dt = Math.min(Math.max(delta || 0, 0), 0.1); // a hidden tab or a long frame shouldn't skip a look
    if (started && autoOn) schedule(dt, eyesBusy, light);
    if (!active.length && flareW < 1e-3) {
      if (dirty) {
        for (const b of bones.values()) { b.bone.position.copy(b.p0); b.bone.quaternion.copy(b.q0); b.bone.scale.copy(b.s0); }
        dirty = false;
      }
      return;
    }
    for (const b of bones.values()) { b.p.copy(b.p0); b.q.copy(b.q0); b.s.copy(b.s0); }
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      a.t += dt;
      const w = weight(a);
      if (a.t >= a.attack + a.hold + a.release) { active.splice(i, 1); continue; }
      if (w <= 0) continue;
      for (const e of a.entries) {
        const st = e.state;
        if (e.prop === 'position') st.p.addScaledVector(e.d, w);
        else if (e.prop === 'quaternion') st.q.multiply(_dq.set(0, 0, 0, 1).slerp(e.d, w));
        else st.s.set(st.s.x * (1 + (e.d.x - 1) * w), st.s.y * (1 + (e.d.y - 1) * w), st.s.z * (1 + (e.d.z - 1) * w));
      }
    }
    if (flareW >= 1e-3) {
      for (const [entries, w] of [[flareL, flareW * (1 + breathAsym)], [flareR, flareW * (1 - breathAsym)]]) {
        for (const e of entries) {
          if (e.prop === 'position') e.state.p.addScaledVector(e.d, w);
          else if (e.prop === 'quaternion') e.state.q.multiply(_dq.set(0, 0, 0, 1).slerp(e.d, Math.min(w, 1)));
        }
      }
    }
    for (const b of bones.values()) { b.bone.position.copy(b.p); b.bone.quaternion.copy(b.q); b.bone.scale.copy(b.s); }
    dirty = true;
  }

  // After the intro: a hello (a lift of the brows, then a blink), then the idle looks and blinks.
  // The intro's closed eyes: a blink held (at strength, 1 = shut) until openEyes lets it release (slower than a blink).
  let eyesShut = null;
  function closeEyes(strength = 1) {
    if (reducedMotion || eyesShut || !play('blink', { hold: 1e9, strength })) return;
    eyesShut = active[active.length - 1];
  }
  function openEyes(release = 0.35) {
    if (!eyesShut) return;
    eyesShut.hold = Math.max(0, eyesShut.t - eyesShut.attack);
    eyesShut.release = release;
    eyesShut = null;
  }

  function start() {
    if (started) return;
    started = true;
    openEyes();
    if (!reducedMotion) {
      pending.push([0.5, 'browsUp', { strength: 1, hold: 0.7 }]);
      pending.push([1.55, 'blink']);
    }
  }

  function stop() {
    active.length = 0;
    pending.length = 0;
    eyesShut = null;
  }

  const available = Object.keys(LOOKS).filter((n) => poses[LOOKS[n].clip]);
  // Console and test hook, as window.__perfDebug: __headExpr.play('browsUp', { hold: 99 }), .stop(), .auto(false).
  window.__headExpr = {
    looks: available,
    play,
    stop,
    auto: (on) => { autoOn = !!on; },
    get active() { return active.map((a) => a.name); },
    get flare() { return flareW; }, // the nostrils' flare this frame (0 between breaths)
  };

  return { update, start, play, stop, closeEyes, openEyes, breathe, available };
}
