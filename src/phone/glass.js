// Exploratory: each picture arrives behind fluted glass, as the head leaves behind it, and the glass draws off as the tile
// comes up the screen. The picture is cut to the tile once, small, so a frame of it is a few dozen strips of one bitmap;
// once clear it is simply the picture.
import { drawPicture } from './film.js';
import { clamp01, smooth } from './motion.js';

const FROM = 1.0, TO = 0.42; // the tile's top, in screens: where the glass starts to go, and where it has gone

export function glass(root) {
  const tiles = [...root.querySelectorAll('.ph-tile__img')].map((img) => ({ img, tile: img.parentElement, canvas: null, pic: null, was: -1, near: false, top: 0 }));
  const by = new Map(tiles.map((t) => [t.tile, t]));
  let raf = 0;

  async function prepare(t) {
    const { img, tile } = t;
    if (t.canvas) return;
    t.canvas = document.createElement('canvas');
    t.canvas.className = 'ph-tile__glass';
    img.loading = 'eager';
    try { await img.decode(); } catch { return; }
    const w = tile.clientWidth, h = tile.clientHeight, k = Math.min(2, window.devicePixelRatio || 1);
    t.canvas.width = Math.round(w * k); t.canvas.height = Math.round(h * k);
    // object-fit: cover, by hand
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / s, sh = h / s;
    const [px, py] = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    // From the file, not the <img>: that way it is decoded off the main thread.
    try {
      const file = await (await fetch(img.currentSrc)).blob();
      t.pic = await createImageBitmap(file, Math.round((img.naturalWidth - sw) * px), Math.round((img.naturalHeight - sh) * py), Math.round(sw), Math.round(sh));
    } catch { return; } // (the plain picture stays)
    img.after(t.canvas);
    img.classList.add('is-behind');
    poke();
  }

  function step() {
    raf = 0;
    const vh = window.innerHeight, y = window.scrollY;
    for (const t of tiles) {
      if (!t.near || !t.pic) continue;
      const p = clamp01((FROM - (t.top - y) / vh) / (FROM - TO));
      if (p === t.was) continue;
      t.was = p;
      const left = 1 - smooth(0, 1, p);
      drawPicture(t.canvas.getContext('2d'), t.pic, left > 0 ? (x) => smooth(0, 1, clamp01(left * 2 - x)) : null, Math.max(6, Math.round(t.tile.clientWidth / 23)));
    }
  }
  const poke = () => { if (!raf) raf = requestAnimationFrame(step); };
  const ahead = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { ahead.unobserve(e.target); prepare(by.get(e.target)); }
  }, { rootMargin: '120% 0px' });
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) { const t = by.get(e.target); t.near = e.isIntersecting; t.top = e.boundingClientRect.top + window.scrollY; }
    poke();
  }, { rootMargin: '10% 0px' });
  for (const t of tiles) { ahead.observe(t.tile); seen.observe(t.tile); }
  window.addEventListener('scroll', () => { if (tiles.some((t) => t.near)) poke(); }, { passive: true });
  // Turned on its side: the plain pictures (they fit themselves).
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    for (const t of tiles) if (t.pic) { t.pic.close(); t.pic = null; t.canvas.remove(); t.img.classList.remove('is-behind'); }
  }, { passive: true });
}
