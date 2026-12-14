// The head's expressions: raised brows (both, or one; the forehead rides up with them), blinks and a slight parting of
// the lips, now and then while the page is open; and the nostrils, flaring a little with each breath (breathe()).
//
// The poses are authored in Blender (blender_head/head_v2.blend, built by tools/head): each Expr_* clip holds a
// rest key and the full expression. Here a pose is the difference between the two, per bone, added on top of the
// rest pose at any strength, so expressions can overlap (a blink during a brow raise). Only face bones move: Neck, Chin
// and Head stay main.js's (the look and the breathing).
//
// On top of these, a tone the page sets (setTone): how focused the face is (the lasers: the brows draw down, the lids
// narrow a little) and how much each eye squints (the cursor on or at an eye: that eye most). It eases toward its target, so the face settles
// into it rather than snapping; it is the BrowsUp pose played backwards (brows down) and a sliver of the blink. And a
// few cues the page sends (react): a flinch, a blink as the page starts to move, a soft hello. Each holds the random
// looks back for a while, so the face reads as answering the visitor rather than doing its own thing.
//
// With the music (main.js, from headGroove.js: music() and beat()): the lids relax a little while the head grooves,
// blinks fall on the beat (one due within about a second is taken on the next beat), now and then a bar's first
// beat brings a soft lift of the brows or a parting of the lips, and the music coming back after a break a fuller
// lift of the brows.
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
  // About a quarter of a second, as a relaxed blink: the lids close quickly and open more slowly.
  blink: { clip: 'Expr_Blink', attack: 0.07, hold: 0.04, release: 0.14, strength: 1, easeA: easeIn, easeR: easeOut },
  // The lips part a little (the jaw drops a hair, the upper lip lifts) and close again, unhurried.
  lipsPart: { clip: 'Expr_LipsPart', attack: 0.7, hold: 0.8, release: 0.8, strength: 0.5 },
};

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
  hello: { look: 'browsUp', opts: { strength: 0.55, hold: 0.5, release: 0.7 }, quiet: 6 },
  // A squint with one brow up (the other eye's): a sceptical look.
  browL: { look: 'browL', opts: { strength: 0.55, attack: 0.4, hold: 1.4, release: 0.8 }, quiet: 4 },
  browR: { look: 'browR', opts: { strength: 0.55, attack: 0.4, hold: 1.4, release: 0.8 }, quiet: 4 },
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
  let nextBlink = rand(3, 5);
  const lastCue = {}; // reaction name -> time it last blinked (s, on the face's clock)
  let clock = 0;
  let nextIdle = rand(5, 8);
  let lastIdle = null;
  const pending = []; // [delay, look, opts]
  const sides = (entries) => ({ L: entries.filter((e) => e.side !== 'R'), R: entries.filter((e) => e.side === 'R') });
  const browPose = sides(poses.Expr_BrowsUp || []);
  const lidPose = sides(poses.Expr_Blink || []);
  const TONES = ['focus', 'squintL', 'squintR', 'music'];
  const toneTo = { focus: 0, squintL: 0, squintR: 0, music: 0 };
  const tone = { focus: 0, squintL: 0, squintR: 0, music: 0 };
  let sinceBlink = 99; // s since the last blink began
  let musicLookWait = 4; // s before a bar can bring a look
  let lastLight = false, lastEyesBusy = false;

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

  function schedule(dt, eyesBusy, light) {
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i][0] -= dt;
      if (pending[i][0] <= 0) { play(pending[i][1], pending[i][2]); pending.splice(i, 1); }
    }
    nextBlink -= dt;
    if (nextBlink <= 0) {
      if (sinceBlink < BLINK_GAP) nextBlink = BLINK_GAP - sinceBlink + rand(0.5, 2); // one has just happened
      else {
        if (!eyesBusy && !active.some((a) => a.name === 'blink')) {
          play('blink');
          if (Math.random() < 0.07) pending.push([0.36, 'blink']); // now and then a double blink
        }
        nextBlink = rand(...BLINK_EVERY);
      }
    }
    if (!idleOn) return;
    nextIdle -= dt;
    if (nextIdle <= 0) {
      if (tone.focus + tone.squintL + tone.squintR > 0.1) nextIdle = rand(2, 4); // the visitor has its attention
      else if (!busy()) {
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
      if (nextIdle <= 0) nextIdle = rand(7, 14);
    }
  }

  // The page's tone (0..1 each: focus, and each eye's squint, by the character's sides), eased toward in update.
  const clamp01 = (v) => (reducedMotion ? 0 : Math.max(0, Math.min(1, v)));
  function setTone(focus = 0, squintL = 0, squintR = 0) {
    toneTo.focus = clamp01(focus);
    toneTo.squintL = clamp01(squintL);
    toneTo.squintR = clamp01(squintR);
  }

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
      nextIdle = Math.max(nextIdle, 5);
    } else if (bar && musicLookWait <= 0 && !attention && Math.random() < 0.22) {
      if (!lastLight && Math.random() < 0.3) play('lipsPart', { strength: rand(0.35, 0.5), attack: 0.35, hold: rand(0.6, 1.2), release: 0.7 });
      else play('browsUp', { strength: rand(0.3, 0.45), attack: 0.2, hold: 0.25, release: 0.55 });
      musicLookWait = rand(6, 10);
      nextIdle = Math.max(nextIdle, 5);
    }
  }

  // A cue from the page. A blink comes only BLINK_GAP after the last and once per cue's cooldown, and stands in for
  // the timer's next one (which starts over), so cues move blinks rather than add them.
  function react(name, { eyesBusy = false } = {}) {
    const r = REACTIONS[name];
    if (!r || !started || !autoOn) return false;
    if (r.look === 'blink') {
      if (eyesBusy || eyesShut || sinceBlink < BLINK_GAP) return false;
      if (r.cooldown && clock - (lastCue[name] ?? -1e9) < r.cooldown) return false;
      if (!play('blink', r.opts)) return false;
      lastCue[name] = clock;
      nextBlink = rand(...BLINK_EVERY);
    } else {
      if (reducedMotion || busy() || !play(r.look, r.opts)) return false;
    }
    nextIdle = Math.max(nextIdle, r.quiet);
    return true;
  }

  function applyPose(entries, w) {
    for (const e of entries) {
      const st = e.state;
      if (e.prop === 'position') st.p.addScaledVector(e.d, w);
      else if (e.prop === 'quaternion') st.q.multiply(_dq.set(0, 0, 0, 1).slerp(e.d, w));
      else st.s.set(st.s.x * (1 + (e.d.x - 1) * w), st.s.y * (1 + (e.d.y - 1) * w), st.s.z * (1 + (e.d.z - 1) * w));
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
    sinceBlink += dt;
    clock += dt;
    musicLookWait = Math.max(0, musicLookWait - dt);
    lastLight = light; lastEyesBusy = eyesBusy;
    if (started && autoOn) schedule(dt, eyesBusy, light);
    for (const k of TONES) {
      const to = started ? toneTo[k] : 0;
      tone[k] += (to - tone[k]) * (1 - Math.exp(-(to > tone[k] ? TONE_IN : TONE_OUT) * dt));
      if (to === 0 && tone[k] < 1e-3) tone[k] = 0;
    }
    const toneOn = tone.focus + tone.squintL + tone.squintR + tone.music > 0;
    if (!active.length && flareW < 1e-3 && !toneOn) {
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
      applyPose(a.entries, w);
    }
    if (toneOn) {
      for (const sd of ['L', 'R']) {
        const sq = tone['squint' + sd];
        const brow = TONE.focus.brow * tone.focus + TONE.squint.brow * sq + TONE.music.brow * tone.music;
        const lids = (TONE.focus.lids * tone.focus + TONE.squint.lids * sq + TONE.music.lids * tone.music) * Math.max(0, 1 - blinkW);
        if (brow) applyPose(browPose[sd], brow);
        if (lids > 1e-4) applyPose(lidPose[sd], lids);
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
    react,
    stop,
    setTone,
    get tone() { return { ...tone }; },
    auto: (on) => { autoOn = !!on; },
    get active() { return active.map((a) => a.name); },
    get flare() { return flareW; }, // the nostrils' flare this frame (0 between breaths)
  };

  return { update, start, play, react, setTone, music, beat, stop, closeEyes, openEyes, breathe, available };
}
