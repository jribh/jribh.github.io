// The phones' film of the head, shot from the real scene. Phones don't draw the scene: their page (src/phone/) plays
// these frames with the scroll. tools/phone/film.mjs opens the site at ?film on a dev server, where main.js loads
// this once the intro is over, and asks for one frame at a time (window.__headFilm.shoot). Never in the live build.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const PIVOT = new THREE.Vector3(-0.48, 17, 3); // the head's own axis (as the face rig's turntable)

export function createHeadFilm(host) {
  const { renderer, scene, camera, composer, model, mixer, chin, expressions, eyeLook, iridUniforms: U, theme, hide, passes, setEyes } = host;

  // The head and its lights turn together on a turntable; the studio the iridescent metal mirrors stays.
  const table = new THREE.Group();
  const lights = scene.children.filter((o) => o.isLight && !o.isHemisphereLight), aims = lights.map((l) => l.target);
  const riders = scene.children.filter((o) => o === model || lights.includes(o) || aims.includes(o));
  scene.add(table);
  for (const o of riders) table.add(o);

  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const out = document.createElement('canvas'), mask = document.createElement('canvas');
  const src = renderer.domElement;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();

  function pose({ yaw = 0, pitch = 0, right = 0, up = 0, wind = 0, blink = 0, gaze = [0, 0] }) {
    q.setFromEuler(e.set(pitch * DEG, yaw * DEG, 0));
    table.quaternion.copy(q);
    table.position.copy(PIVOT).sub(v.copy(PIVOT).applyQuaternion(q));
    mixer.timeScale = 1;
    mixer.setTime(wind);
    expressions.rest();
    if (blink > 0) { expressions.closeEyes(blink); for (let i = 0; i < 20; i++) expressions.update(0.05, {}); }
    eyeLook.rest();
    if (gaze[0] || gaze[1]) for (let i = 0; i < 40; i++) eyeLook.update(0.1, { aim: { x: gaze[0], y: gaze[1] }, idle: false }, 0);
    chin.rotation.set(Math.PI / 2 - up * DEG, -right * DEG / 2.5, -right * DEG);
  }

  /**
   * One frame: its pose, its light and its framing; w x h px, drawn ss times as large. shown: how tall a phone shows it
   * (CSS px), which the brushed metal's grooves are spaced for. Returns a WebP data URL.
   */
  function shoot(s, { w, h, ss = 3, quality = 0.75, frame, shown: tall = 562 }) {
    renderer.info.reset(); // (a new frame for three.js: the skeletons are uploaded once per frame, main.js)
    pose(s);
    const [cx, bottom, width] = frame; // world units: the frame's middle, its foot, its width
    camera.zoom = s.zoom || 1;
    camera.left = cx - width / 2; camera.right = cx + width / 2;
    camera.bottom = bottom; camera.top = bottom + width * h / w;
    camera.updateProjectionMatrix();
    host.fitBrush?.(camera, tall);
    renderer.setPixelRatio(1);
    if (src.width !== w * ss || src.height !== h * ss) composer.setSize(w * ss, h * ss);
    U.uIridRes.value.set(w * ss, h * ss);
    U.uIridHead.value.set(scene.position.x, 17, 11);
    U.uIridTime.value = s.time || 0;
    U.uIridLight.value.set(...(s.lamp || [-0.4, 0.8]));
    if (U.uEyeSun) U.uEyeSun.value = -1; // the eyes change with the sun's edge, not by the page's own switch (updateEyeSwap)
    theme(s);
    renderer.toneMappingExposure = s.exposure ?? 1;
    setEyes(s.eyes ?? 1);

    for (const p of passes) p.enabled = false;
    const shown = hide.filter((o) => o && o.visible);
    shown.forEach((o) => { o.visible = false; });
    out.width = w; out.height = h; mask.width = w; mask.height = h;
    const o = out.getContext('2d'), m = mask.getContext('2d');
    for (const c of [o, m]) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; }

    composer.render();
    o.drawImage(src, 0, 0, w, h);

    // Its outline: the same view in flat white on nothing.
    const room = host.room();
    room.visible = false;
    renderer.setRenderTarget(null);
    scene.overrideMaterial = white;
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    room.visible = true;
    m.drawImage(src, 0, 0, w, h);
    shown.forEach((x) => { x.visible = true; });
    o.globalCompositeOperation = 'destination-in';
    o.drawImage(mask, 0, 0);
    return out.toDataURL('image/webp', quality);
  }

  window.__headFilm = { shoot };
}
