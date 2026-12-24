// The face rig: handles on the head's face, to try out expressions and note them down. Temporary, for working out which
// looks the site should use. A switch at the top left turns it on; main.js loads this file (and faceRig.js, faceRig.css)
// only where the switch is wanted (FACE_RIG there), so nothing of it reaches the site's visitors.
//
// While it is on the page goes to its top and stays there, its own pieces step aside, and the head is the rig's (no
// cursor look, breath, music, blinks or gaze of its own). The view stays as it was: nothing zooms by itself. Dragging a
// handle moves that part of the face under the cursor, as far as the face goes (faceRig.js has the limits and what moves
// with what):
// - the large handle on the nose turns the head (with Shift it tilts it); the head's turn is part of an expression;
// - round handles go any way, tall ones up and down; a line shows how far, with a dot where it rests;
// - the parts that come along light up;
// - both sides move together unless "Both sides" is off or Alt is held;
// - a double click puts a handle back; Ctrl+Z undoes.
// Dragging anywhere else orbits the scene: the head and its lights turn together in front of the camera (the room, the
// glass and the sparks stay). It stays where it is left, but the front holds on to it like a magnet (ORBIT.snap); a
// double click beside the face, or "Front view", brings it back. The wheel zooms.
//
// "Examples" are ready-made expressions (faceRig.json's presets) to start from, and "Strength" makes whatever the face
// shows more or less of itself.
//
// Expressions are kept in this browser (localStorage), each with its timing. "Copy all" puts them on the clipboard as
// JSON: { name: { rig, in, hold, out, pose } }, the pose as faceRig.js's values, so a look on the site can play the same.
import * as THREE from 'three';
import { createFaceRig, CONTROLS, HEAD_DEG, IDS, PRESETS, axesOf, edgeOf, followers, fromOldRig, fromShare, handleIds, handleOf, limit, otherSide, settle, setTo, share, zeroPose } from './faceRig.js';
import './faceRig.css';

const STORE = 'face-rig:expressions';
const ZOOM = { min: 1, max: 2.6 };
// Degrees: a drag's per px; how far it may look down on the head and up at it; how near the front it is drawn there.
const ORBIT = { perPx: { yaw: 0.35, pitch: 0.3 }, down: 60, up: 25, snap: { yaw: 10, pitch: 9 }, pivot: new THREE.Vector3(-0.48, 17, 3) };
const TILT_PER_PX = 0.2; // degrees
const TIMES = { in: 0.3, hold: 0.8, out: 0.6 };
const GRAB = { handle: 18, head: 26 }; // px: how near a handle's middle takes it (the nearest one does)

const el = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className }, props);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v) => Math.round(v * 100) / 100;
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const DEG = Math.PI / 180;
const _v = new THREE.Vector3(), _h = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

/**
 * @param {{ on: boolean, hold: number, view: { right: number, up: number, tilt: number }, update: (dt: number) => void }} state
 *   main.js reads this: on (the rig has the face), hold (0..1, how still the head stands), view (degrees, the head's turn)
 * @param {{ model: THREE.Object3D, clips: THREE.AnimationClip[], camera: THREE.OrthographicCamera, scene: THREE.Scene, takeFace: () => void }} host
 */
export function createFaceRigEditor(state, { model, clips, camera, scene, takeFace }) {
  const root = document.documentElement;
  let rig = null;
  let open = false;           // the switch
  let zoom = 1;
  let pose = zeroPose();
  let both = true;
  const undo = [];

  // ---- the switch
  const toggle = el('button', 'face-rig-switch', { type: 'button' });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', 'false');
  toggle.innerHTML = '<span class="face-rig-switch__label">Face rig</span><span class="face-rig-switch__track"><span class="face-rig-switch__knob"></span></span>';
  toggle.addEventListener('click', () => setOpen(!open));
  document.body.appendChild(toggle);
  const hud = document.querySelector('.performance-hud__content');
  const placeToggle = () => {
    const r = hud?.getBoundingClientRect();
    if (!r?.width) return;
    toggle.style.left = Math.round(r.right + 16) + 'px';
    toggle.style.top = r.top + r.height / 2 + 'px';
  };
  placeToggle();
  window.addEventListener('resize', placeToggle, { passive: true });
  requestAnimationFrame(() => toggle.classList.add('is-shown'));

  // ---- the layer over the page: guide, handles, panel
  const layer = el('div', 'face-rig');
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'face-rig__guide');
  const guidePath = svg.appendChild(document.createElementNS(svgNS, 'path'));
  const guideRest = svg.appendChild(document.createElementNS(svgNS, 'circle'));
  guideRest.setAttribute('r', '2.5');
  const tip = el('div', 'face-rig__tip');
  layer.append(svg);
  const handles = {};
  for (const h of handleIds()) {
    const { id, name, side } = handleOf(h);
    const b = el('button', 'face-rig__handle face-rig__handle--' + (name === 'head' ? 'main' : axesOf(id)), { type: 'button' });
    b.setAttribute('aria-label', CONTROLS[name].label + (side ? (side === 'L' ? ', screen right' : ', screen left') : ''));
    b.addEventListener('keydown', (e) => nudge(e, h)); // (the pointer goes to the layer, which finds the nearest handle)
    b.addEventListener('focus', () => { if (!drag) focusHandle(h); });
    b.addEventListener('blur', () => { if (!drag) focusHandle(null); });
    handles[h] = { el: b, id, name, side, x: 0, y: 0, away: false };
    layer.append(b);
  }
  layer.append(tip);

  // ---- the panel
  const panel = el('div', 'face-rig__panel');
  panel.innerHTML = `
    <div class="face-rig__row">
      <button type="button" class="face-rig__btn" data-front>Front view</button>
      <button type="button" class="face-rig__btn" data-reset>Reset pose</button>
    </div>
    <label class="face-rig__check"><input type="checkbox" data-both checked><span>Move both sides together</span></label>
    <div class="face-rig__row face-rig__times">
      ${[['in', 'In'], ['hold', 'Hold'], ['out', 'Out']].map(([k, l]) => `<label><span>${l} (s)</span><input type="number" min="0" max="5" step="0.05" value="${TIMES[k]}" data-time="${k}"></label>`).join('')}
      <button type="button" class="face-rig__btn" data-play>Play</button>
    </div>
    <label class="face-rig__strength"><span>Strength</span><input type="range" min="0" max="150" step="1" value="100" data-strength><output>100%</output></label>
    <details class="face-rig__examples" open>
      <summary>Examples</summary>
      <div>${Object.keys(PRESETS).map((n) => `<button type="button" class="face-rig__btn" data-example="${n}">${n}</button>`).join('')}</div>
    </details>
    <form class="face-rig__row face-rig__save">
      <input type="text" data-name placeholder="Name this expression" maxlength="40" autocomplete="off" aria-label="Expression's name">
      <button type="submit" class="face-rig__btn face-rig__btn--main">Save</button>
    </form>
    <ul class="face-rig__list"></ul>
    <button type="button" class="face-rig__btn" data-copy>Copy all</button>
    <dl class="face-rig__help">
      ${[['Drag the nose', 'turn the head'], ['Shift + nose', 'tilt the head'], ['Drag elsewhere', 'orbit'], ['Scroll', 'zoom'], ['Alt + drag', 'one side only'], ['Double-click', 'put a handle, or the view, back']].map(([k, d]) => `<dt>${k}</dt><dd>${d}</dd>`).join('')}
    </dl>`;
  layer.append(panel);
  const $ = (q) => panel.querySelector(q);
  const list = $('.face-rig__list'), nameInput = $('[data-name]'), copy = $('[data-copy]');
  const front = $('[data-front]');
  front.addEventListener('click', frontView);
  $('[data-both]').addEventListener('change', (e) => { both = e.target.checked; });
  $('[data-reset]').addEventListener('click', () => { keep(); pose = zeroPose(); nameInput.value = ''; show(); });
  $('[data-play]').addEventListener('click', play);
  const times = () => Object.fromEntries(['in', 'hold', 'out'].map((k) => [k, clamp(parseFloat($(`[data-time=${k}]`).value) || 0, 0, 5)]));

  function play() {
    if (rig.playing) return;
    layer.classList.add('is-playing');
    rig.play(times(), () => layer.classList.remove('is-playing'));
  }

  // ---- ready-made expressions, and how strongly the face shows the one it has
  $('.face-rig__examples').addEventListener('click', (e) => {
    const name = e.target.dataset?.example;
    if (!name || rig.playing) return;
    keep();
    pose = { ...zeroPose(), ...PRESETS[name] };
    nameInput.value = '';
    show();
  });
  const strength = $('[data-strength]'), strengthOut = $('.face-rig__strength output');
  let full = pose, scaled = pose; // the pose at 100%, and what the slider last made of it
  strength.addEventListener('input', () => {
    if (rig.playing) return;
    const to = strength.value;
    followStrength();
    if (pose === full) keep(); // (one step back for the whole drag)
    const k = to / 100;
    scaled = pose = k === 1 ? full : Object.fromEntries(Object.entries(full).map(([id, v]) => [id, v.map((x) => x * k)]));
    strength.value = to; strengthOut.textContent = to + '%';
    show();
  });
  function followStrength() { // a pose from anywhere else is the new 100%
    if (pose === scaled) return;
    full = scaled = pose;
    strength.value = 100; strengthOut.textContent = '100%';
  }

  // ---- kept expressions
  const RIG = 2; // the rig's version, kept with each: older ones are brought into today's units (fromOldRig)
  let saved = [];
  try {
    const kept = JSON.parse(localStorage.getItem(STORE));
    if (Array.isArray(kept)) saved = kept.map((s) => (s.rig === RIG ? s : { ...s, rig: RIG, pose: fromOldRig(s.pose) }));
  } catch { /* none, or unreadable */ }
  function store() {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { note('Not kept after a reload'); }
    drawList();
  }
  // What the controls were set to, without those at rest. (The links are worked out again from it.)
  const compact = (p) => Object.fromEntries(IDS.filter((id) => Math.hypot(...p[id]) > 0.005).map((id) => [id, p[id].map(round)]));
  $('.face-rig__save').addEventListener('submit', (e) => {
    e.preventDefault();
    let name = nameInput.value.trim();
    if (!name) { let n = saved.length + 1; do name = 'Expression ' + n++; while (saved.some((s) => s.name === name)); }
    const entry = { name, rig: RIG, ...times(), pose: compact(pose) };
    const i = saved.findIndex((s) => s.name === name); // (the same name again: that one is changed)
    if (i < 0) saved.push(entry); else saved[i] = entry;
    nameInput.value = name;
    store();
  });
  function load(entry) {
    keep();
    pose = { ...zeroPose(), ...Object.fromEntries(Object.entries(entry.pose).filter(([id]) => IDS.includes(id))) };
    nameInput.value = entry.name;
    for (const k of ['in', 'hold', 'out']) $(`[data-time=${k}]`).value = entry[k];
    show();
  }
  function drawList() {
    list.replaceChildren(...saved.map((entry) => {
      const li = el('li', 'face-rig__item');
      const name = el('button', 'face-rig__name', { type: 'button', textContent: entry.name, title: 'Show ' + entry.name });
      name.addEventListener('click', () => { if (!rig.playing) load(entry); });
      const run = el('button', 'face-rig__btn', { type: 'button', textContent: 'Play' });
      run.setAttribute('aria-label', 'Play ' + entry.name);
      run.addEventListener('click', () => { if (!rig.playing) { load(entry); play(); } });
      const del = el('button', 'face-rig__btn', { type: 'button', textContent: 'Delete' });
      del.setAttribute('aria-label', 'Delete ' + entry.name);
      del.addEventListener('click', () => {
        if (del.dataset.sure) { saved = saved.filter((s) => s !== entry); store(); return; }
        del.dataset.sure = '1'; del.textContent = 'Sure?';
        setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete'; }, 2500);
      });
      li.append(name, run, del);
      return li;
    }));
    copy.disabled = !saved.length;
  }
  let noteTimer = 0;
  function note(text) {
    copy.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { copy.textContent = 'Copy all'; }, 2500);
  }
  copy.addEventListener('click', async () => {
    const lines = saved.map(({ name, ...rest }) => `  ${JSON.stringify(name)}: ${JSON.stringify(rest)}`);
    const text = `{\n${lines.join(',\n')}\n}`;
    try { await navigator.clipboard.writeText(text); note('Copied'); }
    catch { // (no clipboard on a plain http address, such as another machine's view of the dev server)
      const t = el('textarea', '', { value: text });
      document.body.append(t); t.select();
      note(document.execCommand('copy') ? 'Copied' : 'Could not copy');
      t.remove();
    }
  });
  drawList();

  // ---- moving the face
  const bothFor = (e) => both && !(e && e.altKey);
  const keep = () => { undo.push(pose); if (undo.length > 100) undo.shift(); };
  function change(p, id, v, mirrored) {
    let next = setTo(p, id, v);
    const other = otherSide(id);
    if (mirrored && other) next = setTo(next, other, v);
    return next;
  }
  function show() { rig.set(pose); drawGuide(); }

  // A point on the screen (CSS px), given in the Chin bone's frame or that of `matrix`.
  function toScreen(p, out, matrix = rig.chin.matrixWorld) {
    _v.copy(p).applyMatrix4(matrix).project(camera);
    out.x = (_v.x + 1) * 0.5 * window.innerWidth;
    out.y = (1 - _v.y) * 0.5 * window.innerHeight;
    return out;
  }
  // Where a handle would be in each of these poses, and the object whose frame that is in: the Chin bone for the face's
  // (they move in it), its parent for the head's (the bone itself turns).
  function placesIn(h, poses) {
    if (handles[h].name !== 'head') return { of: rig.chin, points: rig.handleIn(h, poses.map(settle)) };
    const nose = rig.handleAt(h, new THREE.Vector3());
    return { of: rig.chin.parent, points: poses.map((p) => nose.clone().applyMatrix4(rig.headMatrix(p, _m))) };
  }

  // The values that bring a handle nearest a place on the screen: from where it is, a few steps along how the skin
  // moves with each value (measured on the face itself, so the handle stays under the cursor in any pose or view).
  // start: its values when it was taken. A direction that hardly shows from here (a head seen in profile, turning) is
  // held to it, or a small slip of the cursor would send it far.
  const WEAK = 0.2; // ... compared with how far the other direction moves the handle
  function reach(h, tx, ty, mirrored, start) {
    const { id } = handles[h], axes = axesOf(id) === 'xy' ? [0, 1] : [1];
    const H = 0.05, L = 6; // L (px^2) keeps a value that hardly moves the skin from running away
    const placed = (values) => { // px from the cursor, for each of these values
      const { of, points } = placesIn(h, values.map((w) => change(pose, id, w, mirrored)));
      return points.map((q) => { const o = toScreen(q, {}, of.matrixWorld); return [tx - o.x, ty - o.y]; });
    };
    let v = [...rig.settled[id]], weak = false;
    for (let n = 0; n < 8; n++) {
      const near = axes.map((k) => { const w = [...v]; w[k] += w[k] > 0 ? -H : H; return w; });
      const [e, ...es] = placed([v, ...near]);
      const J = axes.map((k, i) => { const s = near[i][k] - v[k]; return [(e[0] - es[i][0]) / s, (e[1] - es[i][1]) / s]; });
      const size = J.map((j) => j[0] ** 2 + j[1] ** 2), least = WEAK ** 2 * Math.max(...size);
      const hold = size.map((q) => Math.max(0, least - q));
      weak = hold.some((q) => q > 0);
      if (!weak && Math.hypot(...e) < 0.2) break;
      const g = J.map((j, i) => j[0] * e[0] + j[1] * e[1] + hold[i] * (start[axes[i]] - v[axes[i]]));
      const next = [...v];
      if (axes.length === 1) next[1] += g[0] / (size[0] + L);
      else {
        const A = size[0] + hold[0] + L, C = size[1] + hold[1] + L, B = J[0][0] * J[1][0] + J[0][1] * J[1][1];
        const det = A * C - B * B;
        next[0] += (C * g[0] - B * g[1]) / det;
        next[1] += (A * g[1] - B * g[0]) / det;
      }
      const to = limit(id, next);
      const step = Math.hypot(to[0] - v[0], to[1] - v[1]);
      v = to;
      if (step < 1e-3) break;
    }
    // Pulled past its limits: the nearest place on their edge (so it slides along it, whichever way it is pulled).
    const s = share(id, v);
    if (axes.length === 2 && !weak && Math.abs(s[0]) ** 3 + Math.abs(s[1]) ** 3 > 0.99) {
      let angle = Math.atan2(s[1], s[0]);
      for (let span = 1.5; span > 0.004; span /= 3.5) {
        const angles = [-1, -0.67, -0.33, 0, 0.33, 0.67, 1].map((t) => angle + t * span);
        const off = placed(angles.map((t) => edgeOf(id, t))).map((e) => Math.hypot(...e));
        angle = angles[off.indexOf(Math.min(...off))];
      }
      const edge = edgeOf(id, angle), [a, b] = placed([v, edge]);
      if (Math.hypot(...b) < Math.hypot(...a)) v = edge;
    }
    return v;
  }

  // The handle at a place on the screen: the nearest one, by how near each wants the cursor.
  function pick(x, y) {
    let best = null, least = 1;
    for (const [h, H] of Object.entries(handles)) {
      const d = H.away ? 1 : Math.hypot(H.x - x, H.y - y) / (H.name === 'head' ? GRAB.head : GRAB.handle);
      if (d < least) { least = d; best = h; }
    }
    return best;
  }

  // While a handle is held the pointer's moves are only noted; the face is solved for them once a frame (follow).
  let drag = null;
  function startDrag(e, h) {
    const H = handles[h];
    H.el.focus({ preventScroll: true }); // (so the arrow keys carry on from here)
    drag = { h, from: { x: H.x, y: H.y }, dx: H.x - e.clientX, dy: H.y - e.clientY, x: e.clientX, y: e.clientY, mirrored: bothFor(e), moved: false, tilting: false, start: [...rig.settled[H.id]] };
    layer.classList.add('is-dragging');
    focusHandle(h);
    track(e, (ev) => {
      if (!drag.moved) {
        if (Math.hypot(ev.clientX + drag.dx - drag.from.x, ev.clientY + drag.dy - drag.from.y) < 2) return; // (a click, or the first half of a double click)
        drag.moved = true;
        keep();
      }
      const tilting = H.name === 'head' && ev.shiftKey;
      if (tilting) {
        const t = pose.tilt[0] + (ev.clientX - drag.x) * TILT_PER_PX / HEAD_DEG;
        pose = { ...pose, tilt: limit('tilt', [t, 0]) };
        rig.set(pose);
      } else if (drag.tilting) { drag.dx = H.x - ev.clientX; drag.dy = H.y - ev.clientY; } // (on from where the nose went)
      drag.tilting = tilting;
      drag.x = ev.clientX; drag.y = ev.clientY; drag.mirrored = bothFor(ev);
    }, () => {
      follow();
      drag = null;
      layer.classList.remove('is-dragging');
      focusHandle(h);
    });
  }
  function follow() {
    if (!drag?.moved || drag.tilting) return;
    const { id } = handles[drag.h];
    pose = change(pose, id, reach(drag.h, drag.x + drag.dx, drag.y + drag.dy, drag.mirrored, drag.start), drag.mirrored);
    rig.set(pose);
  }
  // A press on the layer, from here to its end.
  function track(e, move, done) {
    layer.setPointerCapture(e.pointerId);
    const end = () => {
      layer.removeEventListener('pointermove', move);
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.removeEventListener(t, end);
      done();
    };
    layer.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.addEventListener(t, end);
  }
  function putBack(h, mirrored) {
    const { id, name } = handles[h];
    keep();
    pose = change(pose, id, [0, 0], mirrored);
    if (name === 'head') pose = { ...pose, tilt: [0, 0] };
    show();
  }
  function nudge(e, h) {
    const d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[e.key];
    if (!d || rig.playing) return;
    e.preventDefault(); e.stopPropagation();
    const { id, name, side } = handles[h], s = CONTROLS[name].pair && side === 'R' ? -1 : 1;
    const step = name === 'head' ? 1 / HEAD_DEG : 0.1; // (a degree)
    keep();
    if (name === 'head' && e.shiftKey) pose = { ...pose, tilt: limit('tilt', [pose.tilt[0] + d[0] * step, 0]) };
    else {
      const v = rig.settled[id];
      pose = change(pose, id, [v[0] + d[0] * s * step, v[1] + d[1] * step], bothFor(e));
    }
    focusHandle(h);
    rig.set(pose);
  }

  // ---- the guide: how far the handle in hand goes, where it rests, its name and value, and what comes along
  let shown = null, guide = null;
  function focusHandle(h) {
    if (h === null && document.activeElement?.classList.contains('face-rig__handle')) h = Object.keys(handles).find((k) => handles[k].el === document.activeElement); // (the one in use stays shown)
    shown = h;
    const own = h ? handles[h].id : null, other = h && both ? otherSide(own) : null;
    const ids = new Set(h ? [own, other, ...followers(own), ...(other ? followers(other) : [])] : []);
    for (const [k, H] of Object.entries(handles)) {
      H.el.classList.toggle('is-held', k === h);
      H.el.classList.toggle('is-linked', k !== h && ids.has(H.id));
    }
    tip.classList.toggle('is-shown', !!h);
    svg.classList.toggle('is-shown', !!h);
    drawGuide();
  }
  function drawGuide() {
    if (!shown) { guide = null; return; }
    const { id } = handles[shown], N = 48;
    const values = [[0, 0]];
    if (axesOf(id) === 'xy') {
      for (let i = 0; i <= N; i++) values.push(edgeOf(id, i / N * 2 * Math.PI));
    } else for (let i = 0; i <= 8; i++) values.push(fromShare(id, [0, -1 + i / 4]));
    guide = placesIn(shown, values.map((v) => change(pose, id, v, false)));
  }
  function describe(H) {
    const head = H.name === 'head', [x, y] = head ? rig.settled.head.map((v) => v * HEAD_DEG / 100) : share(H.id, rig.settled[H.id]);
    const pc = (v) => Math.round(Math.abs(v) * 100) + (head ? '°' : '%'), parts = [];
    if (Math.abs(y) >= 0.005) parts.push((y > 0 ? 'up ' : 'down ') + pc(y));
    if (Math.abs(x) >= 0.005) parts.push((CONTROLS[H.name].pair ? (x > 0 ? 'out ' : 'in ') : (x > 0 ? 'right ' : 'left ')) + pc(x));
    const tilt = head ? rig.settled.tilt[0] * HEAD_DEG / 100 : 0;
    if (Math.abs(tilt) >= 0.005) parts.push('tilted ' + (tilt > 0 ? 'right ' : 'left ') + pc(tilt));
    return parts.join(', ') || 'at rest';
  }

  // ---- orbiting
  // The head and the lights on it sit on a turntable while the rig is open; they go back into the scene after.
  const turntable = new THREE.Group();
  turntable.name = 'FaceRigTurntable';
  const orbit = { yaw: 0, pitch: 0, to: { yaw: 0, pitch: 0 }, held: false };
  function mount() {
    if (turntable.parent) return;
    const lights = scene.children.filter((o) => o.isLight && !o.isHemisphereLight), aims = lights.map((l) => l.target);
    const turns = scene.children.filter((o) => o === model || lights.includes(o) || aims.includes(o));
    scene.add(turntable);
    for (const o of turns) turntable.add(o);
  }
  function unmount() {
    for (const o of [...turntable.children]) scene.add(o);
    scene.remove(turntable);
  }
  const nearFront = (o) => Math.hypot(o.yaw / ORBIT.snap.yaw, o.pitch / ORBIT.snap.pitch); // 1: where its pull begins
  function unwind() { // (the short way back, after going right round)
    const turns = Math.round(orbit.to.yaw / 360) * 360;
    orbit.to.yaw -= turns; orbit.yaw -= turns;
  }
  function frontView() { unwind(); orbit.to.yaw = 0; orbit.to.pitch = 0; }
  function startOrbit(e) {
    unwind();
    const from = { x: e.clientX, y: e.clientY, ...orbit.to };
    const raw = { ...orbit.to };
    orbit.held = true;
    layer.classList.add('is-turning');
    track(e, (ev) => {
      raw.yaw = from.yaw + (ev.clientX - from.x) * ORBIT.perPx.yaw;
      raw.pitch = clamp(from.pitch + (ev.clientY - from.y) * ORBIT.perPx.pitch, -ORBIT.up, ORBIT.down);
      const pull = smooth(nearFront(raw)); // (less and less of the drag, toward the front)
      orbit.to.yaw = raw.yaw * pull; orbit.to.pitch = raw.pitch * pull;
    }, () => {
      orbit.held = false;
      layer.classList.remove('is-turning');
      if (nearFront(raw) < 1) frontView();
    });
  }
  function stepOrbit(dt) {
    const k = 1 - Math.exp(-(orbit.held ? 24 : 11) * dt);
    for (const a of ['yaw', 'pitch']) {
      orbit[a] += (orbit.to[a] - orbit[a]) * k;
      if (Math.abs(orbit.to[a] - orbit[a]) < 0.01) orbit[a] = orbit.to[a];
    }
    _q.setFromEuler(_e.set(orbit.pitch * DEG, orbit.yaw * DEG, 0)); // (round the head's own axis, then toward us)
    turntable.quaternion.copy(_q);
    turntable.position.copy(ORBIT.pivot).sub(_v.copy(ORBIT.pivot).applyQuaternion(_q));
    const atFront = !orbit.to.yaw && !orbit.to.pitch;
    if (front.disabled !== atFront) front.disabled = atFront;
  }

  // ---- the pointer, the wheel and the keys
  layer.addEventListener('mousedown', (e) => { if (e.target === layer) e.preventDefault(); }); // (keeps the focus where startDrag puts it)
  layer.addEventListener('pointerdown', (e) => {
    if (e.target !== layer || e.button !== 0 || drag || orbit.held) return;
    const h = rig.playing ? null : pick(e.clientX, e.clientY);
    if (h) { startDrag(e, h); return; }
    document.activeElement?.blur?.();
    startOrbit(e);
  });
  const hover = (h) => {
    if (drag || orbit.held) return;
    layer.classList.toggle('is-over', !!h);
    if (shown !== h) focusHandle(h);
  };
  layer.addEventListener('pointermove', (e) => hover(e.target === layer && !rig.playing ? pick(e.clientX, e.clientY) : null));
  layer.addEventListener('pointerleave', () => hover(null));
  layer.addEventListener('dblclick', (e) => {
    if (e.target !== layer) return;
    const h = rig.playing ? null : pick(e.clientX, e.clientY);
    if (h) putBack(h, bothFor(e)); else frontView();
  });
  layer.addEventListener('wheel', (e) => {
    e.stopPropagation();
    if (e.target.closest('.face-rig__panel')) return;
    e.preventDefault();
    zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0012), ZOOM.min, ZOOM.max);
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (!open || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    e.preventDefault();
    if (undo.length && !drag && !rig.playing) { pose = undo.pop(); show(); }
  });

  // ---- on and off
  function setOpen(next) {
    if (next === open) return;
    open = next;
    toggle.setAttribute('aria-checked', String(open));
    root.classList.toggle('face-rig-on', open);
    window.__navLock = open; // the page stays where it is (smoothScroll.js)
    if (open) {
      const scroll = window.smoothScroll;
      if (scroll && scroll.scrollCurrent > 1) scroll.scrollTo(0, 700);
      if (!state.on) takeFace(); // the face's own looks stop, at rest
      if (!rig) rig = createFaceRig(model, clips);
      state.on = true;
      mount();
      if (!layer.isConnected) document.body.appendChild(layer);
      rig.set(pose);
    } else {
      rig.stop();
      document.activeElement?.blur?.();
      focusHandle(null);
      zoom = 1;
      frontView();
      rig.set(zeroPose()); // (what was made stays in `pose` for the next time)
    }
  }

  const p = { x: 0, y: 0 };
  function drawHandles() {
    for (const [h, H] of Object.entries(handles)) {
      toScreen(rig.handleAt(h, _h), p);
      H.x = p.x; H.y = p.y;
      H.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      H.el.classList.toggle('is-set', Math.hypot(...rig.settled[H.id], ...(H.name === 'head' ? rig.settled.tilt : [])) > 0.02);
      // Those on the far side, as the head turns away from us, go. (The nose's is still there in profile.)
      H.away = H.el !== document.activeElement && _v.copy(rig.outOf(h)).transformDirection(rig.chin.matrixWorld).z < (H.name === 'head' ? -0.3 : 0.1);
      H.el.classList.toggle('is-away', H.away);
    }
    // The marks are smaller on a smaller head, where they stand close together.
    const perUnit = window.innerHeight * camera.zoom / (camera.top - camera.bottom);
    layer.style.setProperty('--face-rig-mark', clamp(0.45 + perUnit / 100, 0.65, 1.1).toFixed(2));
    if (!shown || !guide) return;
    const pts = guide.points.map((g) => { toScreen(g, p, guide.of.matrixWorld); return [p.x.toFixed(1), p.y.toFixed(1)]; });
    guidePath.setAttribute('d', 'M' + pts.slice(1).map((q) => q.join(' ')).join('L'));
    guideRest.setAttribute('cx', pts[0][0]); guideRest.setAttribute('cy', pts[0][1]);
    const H = handles[shown], text = CONTROLS[H.name].label + ': ' + describe(H);
    if (tip.textContent !== text) tip.textContent = text;
    tip.style.transform = `translate(${(H.x + 18).toFixed(1)}px, ${(H.y - 34).toFixed(1)}px)`;
  }

  /** Per frame, from main.js, while the rig has the face. */
  state.update = (dt) => {
    if (!state.on) return;
    dt = clamp(dt || 0, 0, 0.05);
    followStrength();
    if (drag) follow(); // (each frame, not only as the pointer moves: the body still follows the head a little)
    const moving = rig.update(dt);
    Object.assign(state.view, rig.headTurn); // (main.js takes the head there on its own spring)
    state.hold += ((open ? 1 : 0) - state.hold) * (1 - Math.exp(-6 * dt));
    stepOrbit(dt);
    const z = camera.zoom + (zoom - camera.zoom) * (1 - Math.exp(-7 * dt));
    camera.zoom = Math.abs(z - zoom) < 5e-4 ? zoom : z;
    camera.updateProjectionMatrix();
    if (open) { drawHandles(); return; }
    if (!moving && camera.zoom === 1 && !orbit.yaw && !orbit.pitch) { // back at rest: the face is its own again
      rig.rest();
      unmount();
      state.on = false; state.hold = 0;
      layer.remove();
    }
  };

  // Console and tests, as __headExpr.
  window.__faceRig = {
    open: setOpen, handles, state, orbit, turntable,
    get pose() { return compact(pose); },
    get settled() { return rig ? compact(rig.settled) : {}; },
    set(q) { pose = { ...zeroPose(), ...q }; show(); },
  };
}
