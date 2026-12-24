// The face rig: handles on the head's face, to try out expressions and note them down. Temporary, for working out which
// looks the site should use. A switch at the end of the fps readout's menu (top left) turns it on; main.js loads this file
// (and faceRig.js, faceRig.css) only where the switch is wanted (FACE_RIG there), so nothing of it reaches the site's visitors.
//
// While it is on the page scrolls as ever, from where it is, so an expression can be seen in every section; its nav and
// strips step aside, and the head is the rig's (no cursor look, breath, music, blinks or gaze of its own), but for the
// scroll's own turns of it (state.base). Behind Work's veil the handles go, and nothing can be dragged. Dragging a handle moves that part of the face under the cursor, as far as the face goes (faceRig.js has the limits and what moves
// with what):
// - the large handle on the nose turns the head (with Shift it tilts it); the head's turn is part of an expression;
// - round handles go any way, tall ones up and down; a line shows how far, with a dot where it rests;
// - the parts that come along light up;
// - both sides move together unless "Both sides" is off or Alt is held;
// - a double click puts a handle back; Ctrl+Z undoes.
// "Show handles" takes the handles off the face, to see it clear.
//
// "Examples" are ready-made expressions (faceRig.json's presets) to start from, and "Strength" makes whatever the face
// shows more or less of itself.
import * as THREE from 'three';
import { createFaceRig, CONTROLS, HEAD_DEG, IDS, PRESETS, axesOf, edgeOf, followers, fromShare, handleIds, handleOf, limit, otherSide, settle, setTo, share, zeroPose } from './faceRig.js';
import './faceRig.css';

const TILT_PER_PX = 0.2; // degrees
const TIMES = { in: 0.9, hold: 2.4, out: 1.8 };
const GRAB = { handle: 18, head: 26 }; // px: how near a handle's middle takes it (the nearest one does)

const el = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className }, props);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v) => Math.round(v * 100) / 100;
const _v = new THREE.Vector3(), _h = new THREE.Vector3(), _m = new THREE.Matrix4();

/**
 * @param {{ on: boolean, hold: number, view: { right: number, up: number, tilt: number }, base: { right: number, up: number }, update: (dt: number) => void, cover: (covered: boolean) => void }} state
 *   main.js reads this: on (the rig has the face), hold (0..1, how still the head stands), view (degrees, the head's turn).
 *   It writes base (degrees, the scroll's turn of the head, under the rig's) and calls cover (the scene is behind Work's veil)
 * @param {{ model: THREE.Object3D, clips: THREE.AnimationClip[], camera: THREE.OrthographicCamera, takeFace: () => void }} host
 */
export function createFaceRigEditor(state, { model, clips, camera, takeFace }) {
  const root = document.documentElement;
  let rig = null;
  let open = false;           // the switch
  let pose = zeroPose();
  let both = true;
  let bare = false;          // the handles hidden
  let covered = false;       // the scene behind Work's veil
  const undo = [];

  // ---- the switch, last in the fps readout's menu (main.js)
  const toggle = el('button', 'face-rig-switch', { type: 'button' });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', 'false');
  toggle.innerHTML = '<span class="face-rig-switch__label">Face rig</span><span class="face-rig-switch__track"><span class="face-rig-switch__knob"></span></span>';
  toggle.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); }); // (a click on the readout closes its menu)
  toggle.addEventListener('keydown', ownSpace);
  const hud = document.querySelector('.performance-hud');
  hud.querySelector('.performance-hud__details').append(toggle);
  // The panel stands under the readout, and under its menu while that is open.
  new ResizeObserver(() => root.style.setProperty('--face-rig-top', hud.offsetTop + hud.offsetHeight + 'px')).observe(hud);

  // Space presses the button in use; smoothScroll.js would scroll the page with it.
  function ownSpace(e) { if (e.key === ' ') e.stopPropagation(); }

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
      <button type="button" class="face-rig__btn" data-reset>Reset pose</button>
    </div>
    <label class="face-rig__check"><input type="checkbox" data-both checked><span>Move both sides together</span></label>
    <label class="face-rig__check"><input type="checkbox" data-handles checked><span>Show handles</span></label>
    <div class="face-rig__row face-rig__times">
      ${[['in', 'In'], ['hold', 'Hold'], ['out', 'Out']].map(([k, l]) => `<label><span>${l} (s)</span><input type="number" min="0" max="5" step="0.05" value="${TIMES[k]}" data-time="${k}"></label>`).join('')}
      <button type="button" class="face-rig__btn" data-play>Play</button>
    </div>
    <label class="face-rig__strength"><span>Strength</span><input type="range" min="0" max="150" step="1" value="100" data-strength><output>100%</output></label>
    <details class="face-rig__examples" open>
      <summary>Examples</summary>
      <div>${Object.keys(PRESETS).map((n) => `<button type="button" class="face-rig__btn" data-example="${n}">${n}</button>`).join('')}</div>
    </details>`;
  panel.addEventListener('keydown', ownSpace);
  layer.append(panel);
  const $ = (q) => panel.querySelector(q);
  $('[data-both]').addEventListener('change', (e) => { both = e.target.checked; });
  $('[data-handles]').addEventListener('change', (e) => {
    bare = !e.target.checked;
    layer.classList.toggle('is-bare', bare);
  });
  $('[data-reset]').addEventListener('click', () => { keep(); pose = zeroPose(); show(); });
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

  // What the controls were set to, without those at rest. (The links are worked out again from it.)
  const compact = (p) => Object.fromEntries(IDS.filter((id) => Math.hypot(...p[id]) > 0.005).map((id) => [id, p[id].map(round)]));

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
    return { of: rig.chin.parent, points: poses.map((p) => nose.clone().applyMatrix4(rig.headMatrix(p, _m, state.base))) };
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
    if (bare || covered) return null;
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
  const guideBase = { right: 0, up: 0 }; // the scroll's turn it was worked out for
  function drawGuide() {
    Object.assign(guideBase, state.base);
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

  // ---- the pointer, the wheel and the keys
  layer.addEventListener('mousedown', (e) => { if (e.target === layer) e.preventDefault(); }); // (keeps the focus where startDrag puts it)
  layer.addEventListener('pointerdown', (e) => {
    if (e.target !== layer || e.button !== 0 || drag || covered) return;
    const h = rig.playing ? null : pick(e.clientX, e.clientY);
    if (h) { startDrag(e, h); return; }
    document.activeElement?.blur?.();
  });
  const hover = (h) => {
    if (drag) return;
    layer.classList.toggle('is-over', !!h);
    if (shown !== h) focusHandle(h);
  };
  layer.addEventListener('pointermove', (e) => hover(e.target === layer && !rig.playing ? pick(e.clientX, e.clientY) : null));
  layer.addEventListener('pointerleave', () => hover(null));
  layer.addEventListener('dblclick', (e) => {
    if (e.target !== layer) return;
    const h = rig.playing ? null : pick(e.clientX, e.clientY);
    if (h) putBack(h, bothFor(e));
  });
  layer.addEventListener('wheel', (e) => {
    const box = e.target.closest('.face-rig__panel, .face-rig__examples > div'); // (the panel's own scroll; else the page scrolls)
    if (box && (e.deltaY < 0 ? box.scrollTop > 0 : box.scrollTop + box.clientHeight < box.scrollHeight - 1)) e.stopPropagation();
  }, { passive: true });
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
    if (open) {
      if (!state.on) takeFace(); // the face's own looks stop, at rest
      if (!rig) rig = createFaceRig(model, clips);
      state.on = true;
      if (!layer.isConnected) document.body.appendChild(layer);
      rig.set(pose);
    } else {
      rig.stop();
      document.activeElement?.blur?.();
      focusHandle(null);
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
    if (open) {
      if (shown && (state.base.right !== guideBase.right || state.base.up !== guideBase.up)) drawGuide(); // (the head's guide turns with the scroll)
      drawHandles();
      return;
    }
    if (!moving) { // back at rest: the face is its own again
      rig.rest();
      state.on = false; state.hold = 0;
      layer.remove();
    }
  };

  /** From main.js, drawn or not (it stops drawing behind Work's veil): the scene is covered, or in sight again. */
  state.cover = (is) => {
    if (is === covered) return;
    covered = is;
    layer.classList.toggle('is-covered', is);
  };

  // Console and tests, as __headExpr.
  window.__faceRig = {
    open: setOpen, handles, state,
    get pose() { return compact(pose); },
    get settled() { return rig ? compact(rig.settled) : {}; },
    set(q) { pose = { ...zeroPose(), ...q }; show(); },
  };
}
