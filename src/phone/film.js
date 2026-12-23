// Plays the head's film (shot by tools/phone/film.mjs) on a canvas, any frame at any time.
//
// A reel is one file: a header (JSON: size, frame count, the order the frames come in, their lengths) and the frames,
// WebP with alpha, coarse to fine: every 8th first, then those between. So a few hundred KB in, the whole move can
// already be scrubbed, and it gets smoother as the rest arrives. Frames are decoded off the main thread, only those near the
// playhead are kept (a decoded frame is about 2 MB), and every 10th stays as a stand-in.

const NEAR = 7;      // frames kept decoded either side of the playhead
const ANCHOR = 10;   // every so many stay decoded
const AT_ONCE = 3;   // decodes under way

export class Reel {
  constructor(url) {
    this.url = url;
    this.count = 0; this.width = 0; this.height = 0;
    this.blobs = []; this.pictures = new Map(); this.busy = new Set();
    this.at = 0; this.dir = 1;
    this.onframe = null; // a frame near the playhead is ready
    this.started = null;
  }

  load() {
    if (!this.started) this.started = this.#read().catch((e) => { this.started = null; console.warn('The film did not load', e); });
    return this.started;
  }

  async #read() {
    const res = await fetch(this.url);
    if (!res.ok) throw new Error(`${this.url}: ${res.status}`);
    let have = new Uint8Array(0), head = null, next = 0;
    const take = (n) => { const part = have.slice(0, n); have = have.subarray(n); return part; };
    const parse = () => {
      if (!head) {
        if (have.length < 4) return;
        const n = new DataView(have.buffer, have.byteOffset).getUint32(0, true);
        if (have.length < 4 + n) return;
        take(4);
        head = JSON.parse(new TextDecoder().decode(take(n)));
        this.count = head.count; this.width = head.width; this.height = head.height;
      }
      while (next < head.order.length && have.length >= head.sizes[next]) {
        this.blobs[head.order[next]] = new Blob([take(head.sizes[next])], { type: 'image/webp' });
        next++;
      }
      this.#decode();
    };
    const add = (part) => { const all = new Uint8Array(have.length + part.length); all.set(have); all.set(part, have.length); have = all; parse(); };
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; add(value); }
    } else add(new Uint8Array(await res.arrayBuffer()));
  }

  /** Puts the playhead at frame i (whole) and says what to draw there: the nearest frame ready, or null. */
  seek(i) {
    if (i !== this.at) { this.dir = i > this.at ? 1 : -1; this.at = i; this.#decode(); }
    return this.nearest(i);
  }

  nearest(i) {
    let best = null, far = Infinity;
    for (const [k, pic] of this.pictures) { const d = Math.abs(k - i); if (d < far) { far = d; best = pic; } }
    return best;
  }

  #decode() {
    if (!this.count) return;
    for (const [k, pic] of this.pictures) {
      if (Math.abs(k - this.at) > NEAR + 3 && k % ANCHOR !== 0) { pic.close?.(); this.pictures.delete(k); }
    }
    const wants = [this.at];
    for (let d = 1; d <= NEAR; d++) wants.push(this.at + d * this.dir, this.at - d * this.dir);
    for (let k = 0; k < this.count; k += ANCHOR) wants.push(k);
    for (const k of wants) {
      if (this.busy.size >= AT_ONCE) return;
      if (k < 0 || k >= this.count || !this.blobs[k] || this.pictures.has(k) || this.busy.has(k)) continue;
      this.busy.add(k);
      createImageBitmap(this.blobs[k]).then((pic) => {
        this.pictures.set(k, pic);
        if (Math.abs(k - this.at) <= NEAR || this.pictures.size < 3) this.onframe?.(k);
      }, () => { this.blobs[k] = null; }).finally(() => { this.busy.delete(k); this.#decode(); });
    }
  }

  /** Lets the decoded frames go (off screen); they come back with the next seek. */
  rest() {
    for (const [k, pic] of this.pictures) if (k !== this.at) { pic.close?.(); this.pictures.delete(k); }
  }
}

const REEDS = 17;
/**
 * Draws a picture on the canvas, through fluted glass where there is any: each reed is a lens that squeezes a wider strip of
 * the picture into its own width. glass(x): how much, 0..1, for a reed at x (0 left .. 1 right).
 */
export function drawPicture(ctx, pic, glass, reeds = REEDS) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!pic) return;
  if (!glass) { ctx.drawImage(pic, 0, 0, w, h); return; }
  const rw = w / reeds, k = pic.width / w;
  for (let i = 0; i < reeds; i++) {
    const g = glass((i + 0.5) / reeds);
    const x0 = Math.round(i * rw), x1 = Math.round((i + 1) * rw);
    if (g <= 0.001) { ctx.drawImage(pic, x0 * k, 0, (x1 - x0) * k, pic.height, x0, 0, x1 - x0, h); continue; }
    // Two halves, so the lens bends more toward the reed's edges than in its middle.
    const mid = (x0 + x1) / 2, half = (x1 - x0) / 2, inner = half * 0.5;
    const near = 1 + 0.9 * g, far = 1 + 5 * g;
    const a = inner * near, b = a + (half - inner) * far;
    const strip = (sx, sw, dx, dw) => ctx.drawImage(pic, sx * k, 0, sw * k, pic.height, dx, 0, dw, h);
    strip(mid - b, b - a, x0, half - inner);
    strip(mid - a, 2 * a, x0 + half - inner, 2 * inner);
    strip(mid + a, b - a, x1 - (half - inner), half - inner);
  }
}
