// The phones' footage of the head, shot from the real scene. Phones don't draw the 3D head: their page plays this in its
// place (phone/scene.js). tools/phone/film.mjs opens the site at ?film on a dev server, where main.js loads this once the
// intro is over, and asks for one picture at a time (window.__headFilm). Never in the live build.
import * as THREE from 'three';

const DEG = Math.PI / 180;

export function createHeadFilm(host) {
  const { renderer, scene, camera, composer, model, mixer, chin, expressions, eyeLook, iridUniforms: U, theme, hide, passes, setEyes, breathe } = host;
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  const letters = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  letters.needsUpdate = true;
  const canvas = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d', { willReadFrequently: true }) }; };
  const out = canvas(), one = canvas(), two = canvas();
  const src = renderer.domElement;

  window.__headExpr?.auto(false); // (no looks of its own in the pictures)

  /** The head's pose. right, up: where it looks (degrees); breath: 0..1; wind: s into the hair's loop; gaze: the eyes' own; orbit: how far the whole of him is turned (degrees, as at Contact: main.js updateSection6Effects); mood: headExpressions.js MOODS. */
  function pose({ right = 0, up = 0, breath = 0, wind = 0, blink = 0, gaze = [0, 0], orbit = 0 }, mood = null) {
    model.rotation.y = orbit * DEG;
    mixer.timeScale = 1;
    mixer.setTime(wind);
    expressions.rest();
    expressions.setMood(mood);
    if (blink > 0) expressions.closeEyes(blink);
    if (blink > 0 || mood) for (let i = 0; i < 20; i++) expressions.update(0.05, {});
    eyeLook.rest();
    if (gaze[0] || gaze[1]) for (let i = 0; i < 40; i++) eyeLook.update(0.1, { aim: { x: gaze[0], y: gaze[1] }, idle: false }, 0);
    chin.rotation.set(Math.PI / 2 - up * DEG, -right * DEG / 2.5, -right * DEG);
    breathe(breath);
  }

  /** The camera on a frame of the scene: [its middle, its foot, its width] in the scene's units, w x h px, drawn ss times as large. */
  function look([cx, bottom, width], w, h, ss) {
    camera.zoom = 1;
    camera.left = cx - width / 2; camera.right = cx + width / 2;
    camera.bottom = bottom; camera.top = bottom + width * h / w;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(1);
    if (src.width !== w * ss || src.height !== h * ss) composer.setSize(w * ss, h * ss);
    U.uIridRes.value.set(w * ss, h * ss);
  }

  /** The scene in a light (main.js theme()), without what the page adds in front of it. */
  function light(s) {
    U.uIridHead.value.set(scene.position.x, 17, 11);
    U.uIridTime.value = s.time || 0;
    U.uIridLight.value.set(...(s.lamp || [-0.4, 0.8]));
    if (U.uEyeSun) U.uEyeSun.value = -1; // the eyes change with the sun's edge, not by the page's own switch (updateEyeSwap)
    theme(s);
    renderer.toneMappingExposure = s.exposure ?? 1;
    setEyes(s.eyes ?? 1);
    for (const p of passes) p.enabled = false;
  }
  const quietly = (draw) => {
    renderer.info.reset(); // (a new frame for three.js: the skeletons are uploaded once per frame, main.js)
    const shown = hide.filter((o) => o && o.visible);
    shown.forEach((o) => { o.visible = false; });
    draw();
    shown.forEach((o) => { o.visible = true; });
  };
  const picture = () => quietly(() => composer.render());
  /** The same view in one flat material, on nothing. */
  const flat = (material) => quietly(() => {
    const room = host.room();
    room.visible = false;
    renderer.setRenderTarget(null);
    scene.overrideMaterial = material;
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    room.visible = true;
  });
  const put = (ctx, x, y, w, h) => { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, x, y, w, h); };

  /** One picture cut out of its room, with alpha, as a WebP data URL (the still head, stillScene.js). */
  function shoot(s, { w, h, ss = 3, quality = 0.75, frame }) {
    pose(s); look(frame, w, h, ss); light(s);
    out.c.width = one.c.width = w; out.c.height = one.c.height = h;
    picture(); put(out.x, 0, 0, w, h);
    flat(white); put(one.x, 0, 0, w, h);
    out.x.globalCompositeOperation = 'destination-in';
    out.x.drawImage(one.c, 0, 0);
    return out.c.toDataURL('image/webp', quality);
  }

  /**
   * One frame of the loop: the same moment in every light, side by side, with what the page needs to put it back in a scene.
   *   dark  | red
   *   light | depth   (near[1]..near[0] from the camera as black..white, nothing: black)
   *   clear           (half size: how much of the words behind the glass hair shows through it)
   * lights: { dark, red, light }, each a light() spec, with the face's mood in it (one that isn't there: black). Returns PNG.
   */
  function sheet(s, { w, h, ss = 2, frame, near, lights }) {
    look(frame, w, h, ss);
    out.c.width = 2 * w; out.c.height = 2 * h + h / 2;
    out.x.fillStyle = '#000'; out.x.fillRect(0, 0, out.c.width, out.c.height);
    const lit = (l) => { pose(s, l.mood); light(l); picture(); };
    if (lights.dark) { lit(lights.dark); put(out.x, 0, 0, w, h); }
    if (lights.light) { lit(lights.light); put(out.x, 0, h, w, h); }
    if (lights.red) {
      lit(lights.red); put(out.x, w, 0, w, h);
      // The glass hair: the red picture with a white wall of letters behind it, less the one without.
      const hw = w / 2, hh = h / 2;
      for (const c of [one, two]) { c.c.width = hw; c.c.height = hh; }
      put(one.x, 0, 0, hw, hh);
      const layer = U.uTextLayer.value, on = U.uTextOn.value;
      U.uTextLayer.value = letters; U.uTextOn.value = 1;
      picture(); put(two.x, 0, 0, hw, hh);
      U.uTextLayer.value = layer; U.uTextOn.value = on;
      const a = one.x.getImageData(0, 0, hw, hh), b = two.x.getImageData(0, 0, hw, hh);
      for (let i = 0; i < a.data.length; i += 4) {
        const d = Math.max(0, b.data[i] - a.data[i], b.data[i + 1] - a.data[i + 1], b.data[i + 2] - a.data[i + 2]);
        a.data[i] = a.data[i + 1] = a.data[i + 2] = d; a.data[i + 3] = 255;
      }
      out.x.putImageData(a, 0, 2 * h);
    }
    away(near, () => put(out.x, w, h, w, h));
    return out.c.toDataURL('image/png');
  }

  /** Its depth from the camera, near[1]..near[0] as black..white, nothing: black; take() while it is on the canvas. */
  function away(near, take) {
    const { near: n, far: f } = camera;
    [camera.near, camera.far] = near; camera.updateProjectionMatrix();
    flat(depth); take();
    camera.near = n; camera.far = f; camera.updateProjectionMatrix();
  }

  /**
   * One frame of the iPads' film for Contact, where the head turns toward the form (phone/shaders.js TURNING): the same moment
   *   dark, facing       | light, facing
   *   light, half turned | light, turned (by degrees)
   *   and half size, side by side: the depths of the light ones; the two reliefs halfway between them, one over the other.
   * reach: the depths a relief spans, from the axis the head turns on 12 units above its black. PNG.
   */
  function turn(s, { w, h, ss = 2, frame, near, reach, lights, by }) {
    look(frame, w, h, ss);
    out.c.width = 2 * w; out.c.height = 2.5 * h;
    out.x.fillStyle = '#000'; out.x.fillRect(0, 0, out.c.width, out.c.height);
    const lit = (l, x, y) => { light(l); picture(); put(out.x, x, y, w, h); };
    pose(s, lights.dark.mood); lit(lights.dark, 0, 0);
    [[0, w, 0], [0.5, 0, h], [1, w, h]].forEach(([part, x, y], i) => {
      pose({ ...s, orbit: -by * part }, lights.light.mood);
      lit(lights.light, x, y);
      away(near, () => put(out.x, i * w / 2, 2 * h, w / 2, h / 2));
    });
    one.c.width = w; one.c.height = h;
    [0.25, 0.75].forEach((part, i) => {
      pose({ ...s, orbit: -by * part }, lights.light.mood);
      one.x.clearRect(0, 0, w, h);
      away(reach, () => put(one.x, 0, 0, w, h));
      const m = relief(one.x.getImageData(0, 0, w, h));
      two.c.width = m.width; two.c.height = m.height; two.x.putImageData(m, 0, 0);
      out.x.imageSmoothingEnabled = true;
      out.x.drawImage(two.c, 1.5 * w, 2 * h + i * h / 4, w / 2, h / 4);
    });
    pose({});
    return out.c.toDataURL('image/png');
  }
  /** A depth picture as a relief a quarter its size: in each cell the nearest that is wholly there (not an edge half on nothing), run on
   *  past the outline, where it sinks toward the axis, and smoothed a little. */
  function relief({ data, width: w, height: h }) {
    const Q = 4, EDGE = 2, AXIS = 76, W = w / Q, H = h / Q, at = (x, y) => data[(y * w + x) * 4];
    const solid = (x, y) => (at(x, y) && !(x >= EDGE && !at(x - EDGE, y)) && !(x < w - EDGE && !at(x + EDGE, y)) && !(y >= EDGE && !at(x, y - EDGE)) && !(y < h - EDGE && !at(x, y + EDGE)) ? at(x, y) : 0);
    let m = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) v = Math.max(v, solid(x * Q + i, y * Q + j));
      m[y * W + x] = v; // (0: nothing there yet)
    }
    for (let left = 1, n = 0; left && n < 500; n++) {
      const o = Float32Array.from(m);
      left = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (m[y * W + x]) continue;
        let sum = 0, c = 0;
        for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) if (m[j * W + i]) { sum += m[j * W + i]; c++; }
        if (c) o[y * W + x] = AXIS + (sum / c - AXIS) * 0.97; else left++;
      }
      m = o;
    }
    const img = new ImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0, c = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = (2 - Math.abs(i)) * (2 - Math.abs(j)); sum += k * (m[Math.min(H - 1, Math.max(0, y + j)) * W + Math.min(W - 1, Math.max(0, x + i))] || AXIS); c += k; }
      const p = (y * W + x) * 4;
      img.data[p] = img.data[p + 1] = img.data[p + 2] = Math.round(sum / c); img.data[p + 3] = 255;
    }
    return img;
  }

  /** The head before the lights come on, as the intro has it (main.js INTRO_DARK), in the loop's frame. PNG. */
  function unlit(s, { w, h, ss = 2, frame }) {
    light({}); // (dark mode's materials on first: dim() takes down what the head wears, and after a red picture that was the red room's)
    const { exposure, blink, eyes } = host.dim(true);
    pose({ ...s, blink }); look(frame, w, h, ss); light({ exposure, eyes });
    out.c.width = w; out.c.height = h;
    picture(); put(out.x, 0, 0, w, h);
    host.dim(false);
    pose({});
    return out.c.toDataURL('image/png');
  }

  /**
   * The lids closing and opening, for the page to lay over the loop's first frames when a blink suits it: one row per
   * frame, dark | red | light (those there are), each the part box ([left, top, right, bottom] in shares of the frame) of that frame. PNG.
   * frames: poses, each with its own blink.
   */
  function lids(frames, { w, h, ss = 2, frame, lights, box }) {
    const x = Math.round(box[0] * w), y = Math.round(box[1] * h), bw = Math.round(box[2] * w) - x, bh = Math.round(box[3] * h) - y;
    const each = [lights.dark, lights.red, lights.light].filter(Boolean);
    out.c.width = each.length * bw; out.c.height = frames.length * bh;
    out.x.imageSmoothingEnabled = true; out.x.imageSmoothingQuality = 'high';
    frames.forEach((s, row) => {
      look(frame, w, h, ss);
      each.forEach((l, i) => {
        pose(s, l.mood); light(l); picture();
        out.x.drawImage(src, x * ss, y * ss, bw * ss, bh * ss, i * bw, row * bh, bw, bh);
      });
    });
    pose({});
    return out.c.toDataURL('image/png');
  }

  /** The empty room in a light, as the page's canvas frames it (left, right, top, bottom in the scene's units), w x h px. PNG. */
  function room(s, { w, h, ss = 4 }) {
    model.visible = false;
    camera.zoom = 1; host.frame(); // (main.js: as this window has it)
    renderer.setPixelRatio(1); composer.setSize(w * ss, h * ss); U.uIridRes.value.set(w * ss, h * ss);
    light(s);
    out.c.width = w; out.c.height = h;
    picture(); put(out.x, 0, 0, w, h);
    model.visible = true;
    return out.c.toDataURL('image/png');
  }

  /** Where the eyes are in a frame, in shares of it (x from the left, y from the top). */
  function eyes(s, { w, h, frame }) {
    pose(s); look(frame, w, h, 1);
    scene.updateMatrixWorld();
    return host.eyes().map((b) => { const v = b.getWorldPosition(new THREE.Vector3()).project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; });
  }

  window.__headFilm = { shoot, sheet, turn, lids, unlit, room, eyes };
}
