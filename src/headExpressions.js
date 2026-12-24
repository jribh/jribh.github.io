// The head's face: blinks, small looks, and the nostrils with each breath (breathe()). The mouth stays shut: the model
// also has a pose that parts the lips (Expr_LipsPart), which the site never plays, and SMALL's poses keep them sealed.
//
// A pose is what each bone does from rest, added on top of the rest pose at any strength, so expressions can overlap (a
// blink during a brow raise). They come from two places: the model's Expr_* clips (authored in Blender: a rest key and
// the full expression), and SMALL below, written in the face rig's controls (faceRig.json) and worked out once at the
// start. Only face bones move: Neck, Chin and Head stay main.js's (the look and the breathing).
//
// The blinks have their timer here. The small looks have none: idleLife.js asks for them (express, blinkWithGaze), as
// part of what the whole head is doing.
//
// The lids go with the eyes (update's gaze): lower as they look down, a little higher as they look up.
//
// On top of these, a tone the page sets (setTone): how focused the face is (the lasers: the brows draw down, the lids
// narrow a little) and how much each eye squints (the cursor on or at an eye: that eye most). It eases toward its target, so the face settles
// into it rather than snapping; it is the BrowsUp pose played backwards (brows down) and a sliver of the blink. And a
// few cues the page sends (react): a flinch, a blink as the page starts to move, a soft hello. Each holds the random
// looks back for a while, so the face reads as answering the visitor rather than doing its own thing.
//
// Under all of these, a mood: how the face rests in each part of the page (MOODS; setMood). The page says which, once
// it has crossed into a part; the change then plays by itself, at a face's own pace, whatever the scroll does. The looks
// and the blinks play on top of it.
//
// With the music (main.js, from headGroove.js: music() and beat()): the lids relax a little while the head grooves,
// blinks fall on the beat (one due within about a second is taken on the next beat), now and then a bar's first
// beat brings a soft lift of the brows, and the music coming back after a break a fuller one.
//
// Cost: none while the face is at rest (between breaths' flares too). While an expression plays, or in a mood, a few dozen bone transforms per frame on the
// CPU; the face is skinned on the GPU every frame anyway, so the GPU does the same work as before.
import * as THREE from 'three';
import { bakePoses } from './faceRig.js';

const DRIVEN_ELSEWHERE = new Set(['Neck', 'Chin', 'Head']);

const smooth = (x) => x * x * (3 - 2 * x);
const easeIn = (x) => x * x;
const easeOut = (x) => 1 - (1 - x) * (1 - x);

// Looks: which clip, which side (both by default), timing in seconds, strength (1 = as authored).
const LOOKS = {
  browsUp: { clip: 'Expr_BrowsUp', attack: 0.3, hold: 0.8, release: 0.6, strength: 0.9 },
  browL: { clip: 'Expr_BrowsUp', side: 'L', attack: 0.32, hold: 1.1, release: 0.65, strength: 1 },
  browR: { clip: 'Expr_BrowsUp', side: 'R', attack: 0.32, hold: 1.1, release: 0.65, strength: 1 },
  // About a third of a second, as a relaxed blink: the lids close quickly and open more slowly, slowest at the end.
  blink: { clip: 'Expr_Blink', attack: 0.075, hold: 0.035, release: 0.21, strength: 1, easeA: easeIn, easeR: easeOut },
  // idleLife.js's (SMALL): slow to come, slower to go.
  lift: { clip: 'lift', attack: 0.4, hold: 0.5, release: 1.1, strength: 1 },
  wonderL: { clip: 'wonderL', attack: 0.45, hold: 1.2, release: 1, strength: 1 },
  wonderR: { clip: 'wonderR', attack: 0.45, hold: 1.2, release: 1, strength: 1 },
  think: { clip: 'think', attack: 0.6, hold: 1.5, release: 1.2, strength: 1 },
  soften: { clip: 'soften', attack: 1, hold: 2, release: 1.8, strength: 1 },
  press: { clip: 'press', attack: 0.35, hold: 0.45, release: 0.8, strength: 1 },
};

// Small looks, in the face rig's controls (faceRig.json: 1 is the most a real, expressive face does). Kept to about a
// quarter of that: they should be felt more than seen. No smile (the user found the head's weird): the corners only
// ease. The lips stay shut.
const both = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => [[k + '.L', v], [k + '.R', v]]));
const wonder = (up, other) => ({ ['browMid.' + up]: [0, 0.34], ['browOut.' + up]: [0, 0.16], ['browIn.' + other]: [0, -0.14], ['lidUp.' + other]: [0, -0.06] });
const SMALL = {
  lift: both({ browMid: [0, 0.22], browIn: [0, 0.08] }),                       // both brows: oh, you
  wonderL: wonder('L', 'R'), wonderR: wonder('R', 'L'),                        // one brow
  think: { ...both({ browIn: [-0.12, -0.28], lidLow: [0, 0.2], corner: [-0.06, -0.04] }), chin: [0, 0.18] }, // drawn in a little
  soften: both({ browIn: [0, 0.1], browOut: [0, -0.12], lidUp: [0, -0.1], corner: [0.03, 0.12] }), // everything lets go
  press: { ...both({ corner: [-0.1, -0.1] }), chin: [0, 0.32], lipLow: [0, 0.2] },               // the lips settle
};
// Moods: how the face rests in a part of the page (SECTION_MOODS in main.js has which, where). In the same controls, so
// the face rig's "Copy all" gives values to use here. They stay for as long as the section does, so they are as quiet as
// the small looks: seen beside the plain face, not noticed coming. No smile here either; the lips stay shut.
const MOODS = {
  // Section 2, EYE CANDY: intrigued. Both brows a little up, the inner ends too (or it reads as a frown), the eyes open.
  // (One brow up over narrowed eyes was turned down.)
  intrigued: both({ browMid: [0, 0.46], browIn: [0, 0.26], browOut: [0, 0.12], lidUp: [0, 0.08] }),
  // About: open and earnest, the inner brows up.
  earnest: both({ browIn: [0, 0.36], browMid: [0, 0.16], lidUp: [0, 0.06] }),
  // After Work: everything lets go.
  eased: both({ browIn: [0, 0.22], browOut: [0, -0.2], lidUp: [0, -0.22], corner: [0.04, 0.18] }),
  // Contact: warm. The brows and the cheeks lift a little; the corners ease, short of a smile.
  warm: both({ browMid: [0, 0.22], browIn: [0, 0.18], lidLow: [0, 0.2], cheek: [0, 0.12], corner: [0.04, 0.22] }),
};
// How much of MOODS the face wears (at 1 the user found them too noticeable), and a change of mood: critically damped
// springs (1/s), the new one nine tenths there in about 0.35 s, the old one letting go meanwhile.
const MOOD = { amount: 0.55, in: 11, out: 8 };
// How far a look may lean to one side (a face is never even), and the brows' dip and the lids with the gaze.
const LEAN = 0.18;
const BLINK_BROW = -0.05;
const GAZE_LIDS = { down: 0.13, up: 0.05 };

// The tone's poses at full focus or squint: BrowsUp's weight (negative: down) and the blink's (the lids narrowing).
// The squint is per eye (each side's own brow and lids).
const TONE = {
  focus: { brow: -0.32, lids: 0.12 },
  squint: { brow: -0.14, lids: 0.13 },
  music: { brow: 0, lids: 0.07 }, // both eyes, by how much the head grooves
};
const TONE_IN = 5, TONE_OUT = 2.2; // 1/s: settling into the tone, and out of it

// Blinks: the timer's spread (s; about seven a minute, as someone looking at a screen), and the least time between
// two blinks that aren't a double (s). The page's cues only bring a blink forward; they never add to the rate.
const BLINK_EVERY = [5, 10];
const BLINK_GAP = 2.5;

// Cues from the page (react): the look played, how long the random looks then wait (s), and for blinks, how long the
// same cue then waits before it can blink again (s): a cursor circling the eyes shouldn't keep them blinking.
const REACTIONS = {
  flinch: { look: 'blink', opts: { attack: 0.05, hold: 0.04, release: 0.13 }, quiet: 3, cooldown: 9 },
  glance: { look: 'blink', quiet: 0, cooldown: 4 },
  gaze: { look: 'blink', quiet: 0, cooldown: 7 }, // with a jump of the eyes (idleLife.js)
  hello: { look: 'browsUp', opts: { strength: 0.3, hold: 0.5, release: 0.7 }, quiet: 6 },
  // A squint with one brow up (the other eye's): a sceptical look.
  browL: { look: 'browL', opts: { strength: 0.35, attack: 0.4, hold: 1.4, release: 0.8 }, quiet: 4 },
  browR: { look: 'browR', opts: { strength: 0.35, attack: 0.4, hold: 1.4, release: 0.8 }, quiet: 4 },
};

const UNUSED = new Set(['Expr_LipsPart']); // in the model, never played

const rand = (a, b) => a + Math.random() * (b - a);
const _dq = new THREE.Quaternion();

export function readPose(model, clip) {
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
  for (const clip of clips) if (clip.name.startsWith('Expr_') && !UNUSED.has(clip.name)) poses[clip.name] = readPose(model, clip);

  if (!reducedMotion) Object.assign(poses, bakePoses(model, clips, { ...SMALL, ...MOODS }));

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
  let autoOn = true; // blinks and the small looks (__headExpr.auto(false) holds them, for tests)
  let dirty = false;
  let nextBlink = rand(3, 5);
  const lastCue = {}; // reaction name -> time it last blinked (s, on the face's clock)
  let clock = 0;
  let quiet = 0; // s the small looks still wait (after a cue)
  let lastWonder = null, blinkAt = 0;
  const pending = []; // [delay, look, opts]
  const sides = (entries) => ({ L: entries.filter((e) => e.side !== 'R'), R: entries.filter((e) => e.side === 'R') });
  const browPose = sides(poses.Expr_BrowsUp || []);
  const lidPose = sides(poses.Expr_Blink || []);
  // The moods: each one's lids apart from the rest of it, as they give way to a blink.
  const lidBones = new Set((poses.Expr_Blink || []).map((e) => e.bone));
  const moods = Object.keys(MOODS).filter((n) => poses[n]).map((name) => ({
    name, lids: poses[name].filter((e) => lidBones.has(e.bone)), face: poses[name].filter((e) => !lidBones.has(e.bone)), at: 0, v: 0,
  }));
  const TONES = ['focus', 'squintL', 'squintR', 'music'];
  const toneTo = { focus: 0, squintL: 0, squintR: 0, music: 0 };
  const tone = { focus: 0, squintL: 0, squintR: 0, music: 0 };
  let sinceBlink = 99; // s since the last blink began
  let musicLookWait = 4; // s before a bar can bring a look
  let lastEyesBusy = false;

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
      lean: opts.lean ?? 0,
      easeA: look.easeA || smooth,
      easeR: look.easeR || smooth,
    });
    if (look.clip === 'Expr_Blink') sinceBlink = 0;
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
  // A cue from the page comes before a small look: that one lets go, and only another cue's look is in its way.
  function makeWay() {
    for (const a of active) {
      if (!(a.name in SMALL)) continue;
      const w = weight(a);
      Object.assign(a, { strength: w, t: 0, attack: 0, hold: 0, release: 0.4, easeR: smooth });
    }
    return !active.some((a) => a.name !== 'blink' && !(a.name in SMALL));
  }

  function schedule(dt, eyesBusy) {
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i][0] -= dt;
      if (pending[i][0] <= 0) { play(pending[i][1], pending[i][2]); pending.splice(i, 1); }
    }
    nextBlink -= dt;
    if (nextBlink <= 0) {
      if (sinceBlink < BLINK_GAP) nextBlink = BLINK_GAP - sinceBlink + rand(0.5, 2); // one has just happened
      else {
        if (!eyesBusy && !active.some((a) => a.name === 'blink')) {
          // (now and then not quite shut, as many real ones aren't)
          play('blink', { strength: Math.random() < 0.12 ? rand(0.78, 0.92) : 1, release: rand(0.18, 0.26) });
          if (Math.random() < 0.07) pending.push([0.36, 'blink']); // now and then a double blink
        }
        nextBlink = rand(...BLINK_EVERY);
      }
    }
    quiet = Math.max(0, quiet - dt);
  }

  // The visitor, the music or a look under way has the face.
  const occupied = () => !started || !autoOn || !!eyesShut || quiet > 0 || pending.length > 0 || busy()
    || tone.focus + tone.squintL + tone.squintR > 0.1;
  /** A small look (SMALL; 'wonder' is one brow, either), if nothing else has the face. No two are quite the same. */
  function express(name, strength = 1) {
    if (reducedMotion || occupied()) return false;
    let n = name;
    if (name === 'wonder') n = lastWonder = (Math.random() < 0.7) === (lastWonder === 'wonderL') ? 'wonderR' : 'wonderL';
    const l = LOOKS[n];
    return !!l && play(n, {
      strength: l.strength * strength * rand(0.75, 1), attack: l.attack * rand(0.9, 1.2), hold: l.hold * rand(0.7, 1.4), release: l.release * rand(0.9, 1.2),
      lean: rand(-LEAN, LEAN),
    });
  }

  // The page's tone (0..1 each: focus, and each eye's squint, by the character's sides), eased toward in update.
  const clamp01 = (v) => (reducedMotion ? 0 : Math.max(0, Math.min(1, v)));
  function setTone(focus = 0, squintL = 0, squintR = 0) {
    toneTo.focus = clamp01(focus);
    toneTo.squintL = clamp01(squintL);
    toneTo.squintR = clamp01(squintR);
  }

  /** The mood the page is in (null: the plain face). A new one plays from here on its own (MOOD). */
  let moodName = null;
  function setMood(name) { moodName = name; }

  // The music: how much the head grooves (0..1, already eased in headGroove.js), and each of its beats.
  function music(amount = 0) { toneTo.music = clamp01(amount); }
  function beat({ bar = false, surge = false } = {}) {
    if (!started || !autoOn) return;
    if (nextBlink < 1.2 && !lastEyesBusy && !eyesShut && sinceBlink > BLINK_GAP && !active.some((a) => a.name === 'blink')) {
      play('blink');
      nextBlink = rand(...BLINK_EVERY);
    }
    if (reducedMotion || busy()) return;
    const attention = tone.focus + tone.squintL + tone.squintR > 0.1; // the visitor has the face's attention
    if (surge && !attention) {
      play('browsUp', { strength: 0.7, attack: 0.22, hold: 0.45, release: 0.6 });
      musicLookWait = rand(6, 10);
      quiet = Math.max(quiet, 5);
    } else if (bar && musicLookWait <= 0 && !attention && Math.random() < 0.22) {
      play('browsUp', { strength: rand(0.3, 0.45), attack: 0.2, hold: 0.25, release: 0.55 });
      musicLookWait = rand(6, 10);
      quiet = Math.max(quiet, 5);
    }
  }

  // A cue from the page. A blink comes only BLINK_GAP after the last and once per cue's cooldown, and stands in for
  // the timer's next one (which starts over), so cues move blinks rather than add them.
  function react(name, { eyesBusy = false } = {}) {
    const r = REACTIONS[name];
    if (!r || !started || !autoOn) return false;
    if (r.look === 'blink') {
      if (eyesBusy || lastEyesBusy || eyesShut || sinceBlink < BLINK_GAP) return false;
      if (r.cooldown && clock - (lastCue[name] ?? -1e9) < r.cooldown) return false;
      if (!play('blink', r.opts)) return false;
      lastCue[name] = clock;
      nextBlink = rand(...BLINK_EVERY);
    } else {
      if (reducedMotion || !makeWay() || !play(r.look, r.opts)) return false;
    }
    quiet = Math.max(quiet, r.quiet);
    return true;
  }


  function applyPose(entries, weight, lean = 0) {
    for (const e of entries) {
      const st = e.state;
      const w = !lean || !e.side ? weight : weight * (e.side === 'L' ? 1 + lean : 1 - lean);
      if (e.prop === 'position') st.p.addScaledVector(e.d, w);
      else if (e.prop === 'quaternion') st.q.multiply(_dq.set(0, 0, 0, 1).slerp(e.d, w));
      else st.s.set(st.s.x * (1 + (e.d.x - 1) * w), st.s.y * (1 + (e.d.y - 1) * w), st.s.z * (1 + (e.d.z - 1) * w));
    }
  }

  // The nostrils with the breath (Expr_NostrilFlare): they open with the air going in (idleLife.js's inhale, 0 to about
  // its depth), so before the head is at its highest, and are at rest as it goes out. A little uneven, and not the same
  // side each time.
  const flare = poses.Expr_NostrilFlare || null;
  const flareL = flare ? flare.filter((e) => e.side === 'L') : [];
  const flareR = flare ? flare.filter((e) => e.side === 'R') : [];
  let breathAsym = 0;
  let flareW = 0;
  function breathe(inhale) {
    if (!flare || reducedMotion) { flareW = 0; return; }
    if (inhale <= 0 && flareW > 0) breathAsym = rand(-0.12, 0.12);
    flareW = 0.75 * Math.max(0, inhale);
  }

  // gaze: how far down the eyes look (-1..1, up is negative), for the lids.
  function update(delta, { eyesBusy = false, gaze = 0 } = {}) {
    const dt = Math.min(Math.max(delta || 0, 0), 0.1); // a hidden tab or a long frame shouldn't skip a look
    sinceBlink += dt;
    clock += dt;
    musicLookWait = Math.max(0, musicLookWait - dt);
    lastEyesBusy = eyesBusy;
    if (started && autoOn) schedule(dt, eyesBusy);
    for (const k of TONES) {
      const to = started ? toneTo[k] : 0;
      tone[k] += (to - tone[k]) * (1 - Math.exp(-(to > tone[k] ? TONE_IN : TONE_OUT) * dt));
      if (to === 0 && tone[k] < 1e-3) tone[k] = 0;
    }
    let moodOn = false;
    for (const m of moods) {
      const on = started && m.name === moodName;
      const to = on ? MOOD.amount : 0, k = on ? MOOD.in : MOOD.out;
      if (m.at === to && !m.v) { moodOn ||= to > 0; continue; }
      const j0 = m.at - to, j1 = m.v + k * j0, e = Math.exp(-k * dt); // (as main.js's _spring)
      m.at = to + (j0 + j1 * dt) * e;
      m.v = (m.v - k * j1 * dt) * e;
      if (Math.abs(m.at - to) < 5e-4 && Math.abs(m.v) < 5e-4) { m.at = to; m.v = 0; }
      moodOn ||= m.at > 0;
    }
    const gazeLids = !started ? 0 : gaze > 0 ? GAZE_LIDS.down * gaze : GAZE_LIDS.up * gaze;
    const toneOn = tone.focus + tone.squintL + tone.squintR + tone.music > 0 || Math.abs(gazeLids) > 1e-3;
    blinkAt = 0;
    if (!active.length && flareW < 1e-3 && !toneOn && !moodOn) {
      if (dirty) {
        for (const b of bones.values()) { b.bone.position.copy(b.p0); b.bone.quaternion.copy(b.q0); b.bone.scale.copy(b.s0); }
        dirty = false;
      }
      return;
    }
    for (const b of bones.values()) { b.p.copy(b.p0); b.q.copy(b.q0); b.s.copy(b.s0); }
    let blinkW = 0; // how shut the blinks have the lids: the tone's narrowing gives way to them, so they never overshoot
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      a.t += dt;
      const w = weight(a);
      if (a.t >= a.attack + a.hold + a.release) { active.splice(i, 1); continue; }
      if (w <= 0) continue;
      if (a.name === 'blink') blinkW += w;
      applyPose(a.entries, w, a.lean);
    }
    blinkAt = Math.min(1, blinkW);
    if (blinkAt > 0 && !eyesShut && !reducedMotion) { applyPose(browPose.L, BLINK_BROW * blinkAt); applyPose(browPose.R, BLINK_BROW * blinkAt); }
    if (moodOn) {
      for (const m of moods) {
        if (m.at <= 0) continue;
        applyPose(m.face, m.at);
        if (blinkW < 1) applyPose(m.lids, m.at * (1 - blinkW));
      }
    }
    if (toneOn) {
      for (const sd of ['L', 'R']) {
        const sq = tone['squint' + sd];
        const brow = TONE.focus.brow * tone.focus + TONE.squint.brow * sq + TONE.music.brow * tone.music;
        const lids = (TONE.focus.lids * tone.focus + TONE.squint.lids * sq + TONE.music.lids * tone.music + gazeLids) * Math.max(0, 1 - blinkW);
        if (brow) applyPose(browPose[sd], brow);
        if (Math.abs(lids) > 1e-4) applyPose(lidPose[sd], lids);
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

  // After the intro: a hello (a lift of the brows, then a blink), then the blinks and the small looks.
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

  /** Everything stopped and the face at rest at once (the face rig takes it over, faceRigEditor.js). */
  function rest() {
    stop();
    for (const k of TONES) tone[k] = 0;
    for (const m of moods) m.at = m.v = 0; // (it comes back slowly)
    for (const b of bones.values()) { b.bone.position.copy(b.p0); b.bone.quaternion.copy(b.q0); b.bone.scale.copy(b.s0); }
    dirty = false;
  }

  const available = Object.keys(LOOKS).filter((n) => poses[LOOKS[n].clip]);
  // Console and test hook, as window.__perfDebug: __headExpr.play('browsUp', { hold: 99 }), .stop(), .auto(false).
  window.__headExpr = {
    looks: available,
    play,
    express,
    blinkWithGaze: () => react('gaze'),
    react,
    stop,
    setTone,
    get tone() { return { ...tone }; },
    get mood() { return Object.fromEntries(moods.map((m) => [m.name, m.at])); },
    auto: (on) => { autoOn = !!on; },
    get active() { return active.map((a) => a.name); },
    get flare() { return flareW; }, // the nostrils' flare this frame (0 between breaths)
  };

  return {
    get occupied() { return occupied(); },
    /** How shut the blinks have the lids, 0..1. */
    get blinkAmount() { return blinkAt; },
    express,
    /** A blink with a jump of the eyes, if one isn't too soon (it stands in for the timer's next). */
    blinkWithGaze: () => react('gaze'),
    update, start, play, react, setTone, setMood, music, beat, stop, rest, closeEyes, openEyes, breathe, available,
  };
}
