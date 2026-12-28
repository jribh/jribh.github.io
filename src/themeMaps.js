import * as THREE from 'three';

// A baked theme's maps (light mode's head, main.js), there before anyone asks for the mode:
// - ahead() fetches the files, once the page's cards have theirs (fetchPictures.js);
// - once the opening is over (open()), a worker decodes them and cuts them into strips, and those go to the graphics chip one a
//   frame, while the page stands still. Whole, the hair's map held the page for 5 to 40 ms, in Safari for 120 (it decodes on the
//   main thread, too);
// - load() is for someone who wants the mode now: from there on nothing waits, neither for its turn on the line nor for the scroll.
// The mode itself waits for none of it (sceneTheme.js): the room and the page change at once, and the head follows.

const STRIP = 1 << 19;             // pixels handed over in a frame (2 MB: 0.8 ms in Chrome, 5 in Safari)
const AGAIN = [500, 2000, 5000];   // ms until a file that didn't come is asked for again
const SLOWEST = 60000;             // ms after which one that is still coming counts as lost

const AS_IT_IS = "{ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }";
const DECODER = `onmessage = async ({ data }) => {
  try {
    const whole = await createImageBitmap(data, ${AS_IT_IS}), w = whole.width, h = whole.height, rows = Math.max(1, Math.floor(${STRIP} / w)), strips = [];
    for (let y = 0; y < h; y += rows) strips.push(await createImageBitmap(whole, 0, y, w, Math.min(rows, h - y), ${AS_IT_IS}));
    whole.close();
    postMessage({ w, h, rows, strips }, strips);
  } catch (e) { postMessage({ error: String(e) }); }
};`;

const frame = () => new Promise((done) => requestAnimationFrame(done));

/**
 * @param {object} o
 * @param {THREE.WebGLRenderer} o.renderer
 * @param {Record<string, string>} o.urls  each map's address, by its key
 * @param {(key: string, tex: THREE.Texture) => void} o.dress  gives a map its settings, before the chip has it
 * @param {(maps: Record<string, THREE.Texture>) => void} o.done  all of them are on the graphics chip
 * @param {() => number} o.scroll  where the page is
 */
export function createThemeMaps({ renderer, urls, dress, done, scroll }) {
  let ready = false, coming = null, files = null, run = 0;
  let asked = false, ask, wanted;   // someone wants the mode (wanted resolves)
  let open;
  const opened = new Promise((r) => { open = r; });
  const calm = () => { asked = false; wanted = new Promise((r) => { ask = r; }); };
  calm();

  async function file(url) {
    for (let i = 0; ; i++) {
      try {
        const res = await fetch(url, { priority: asked ? 'high' : 'low', signal: AbortSignal.timeout?.(SLOWEST) });
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        return await res.blob();
      } catch (e) {
        if (i >= AGAIN.length) throw e;
        const pause = new Promise((r) => setTimeout(r, AGAIN[i]));
        await (asked ? pause : Promise.race([pause, wanted]));
      }
    }
  }
  const fetched = () => (files ||= Promise.all(Object.entries(urls).map(async ([key, url]) => [key, await file(url)]))
    .catch((e) => { files = null; throw e; }));

  /** The next frame in which the page stands still; the next one, if someone waits. */
  async function turn() {
    for (let y; ;) { y = scroll(); await frame(); if (asked || scroll() === y) return; }
  }

  let worker = null;
  const decode = (blob) => new Promise((ok, no) => {
    worker ||= new Worker(URL.createObjectURL(new Blob([DECODER], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => (data.strips ? ok(data) : no(new Error(data.error)));
    worker.onerror = no;
    worker.postMessage(blob);
  });

  async function toChip(key, blob) {
    await turn();
    const cut = await decode(blob).catch(() => null);
    if (!cut) { // (a browser without the means: whole)
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      await img.decode();
      const tex = new THREE.Texture(img);
      tex.needsUpdate = true;
      dress(key, tex);
      renderer.initTexture(tex);
      return tex;
    }
    const tex = new THREE.DataTexture(null, cut.w, cut.h);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    dress(key, tex);
    renderer.initTexture(tex); // (empty: only its room)
    const gl = renderer.getContext(), bound = () => renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(tex).__webglTexture);
    for (let i = 0; i < cut.strips.length; i++) {
      await turn();
      bound();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i * cut.rows, gl.RGBA, gl.UNSIGNED_BYTE, cut.strips[i]);
      cut.strips[i].close();
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  async function bring() {
    const mine = run, got = await fetched(), maps = {};
    await Promise.race([opened, wanted]);
    try {
      for (const [key, blob] of got) {
        maps[key] = await toChip(key, blob);
        if (mine !== run) return false; // (the chip has lost them meanwhile)
      }
    } finally { worker?.terminate(); worker = null; }
    files = null;
    done(maps);
    return (ready = true);
  }
  function start() {
    return (coming ||= bring().catch((e) => { console.warn("Light mode's head did not load", e); return false; }).then((ok) => { coming = null; if (!ok) calm(); return ok; }));
  }

  return {
    /** They are on the chip. */
    get ready() { return ready; },
    /** Someone is waiting for them. */
    get awaited() { return asked && !ready; },
    /** Resolves once the files are here, or can't be had. */
    ahead() { if (!ready) start(); return ready ? Promise.resolve() : fetched().then(() => {}, () => {}); },
    /** The opening is over. */
    open,
    /** Wanted now. Resolves to whether they came. */
    load() { if (ready) return Promise.resolve(true); asked = true; ask(); return start(); },
    /** The graphics context was lost, and they with it. */
    lost() { run++; if (!ready && !coming) return; const was = coming; ready = false; Promise.resolve(was).then(start); },
  };
}
