// About's first words light up one after another as they come up the screen, as fast as the thumb reads them, and the
// space shuttle crosses its tile.
import { clamp01, setStyle } from './motion.js';

export function about(root) {
  const big = root.querySelector('.ph-about__big'), rocket = root.querySelector('.ph-tile__rocket'), tile = rocket.parentElement;
  const words = [];
  for (const node of [...big.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parts = document.createDocumentFragment();
      for (const bit of node.textContent.split(/(\s+)/)) {
        if (!bit.trim()) { parts.append(bit); continue; }
        const s = document.createElement('span'); s.textContent = bit; parts.append(s); words.push(s);
      }
      node.replaceWith(parts);
    } else { const s = document.createElement('span'); node.replaceWith(s); s.append(node); words.push(s); }
  }
  let raf = 0; const near = new Set();
  function step() {
    raf = 0;
    const vh = window.innerHeight;
    if (near.has(big)) {
      const b = big.getBoundingClientRect(), at = clamp01((vh * 0.86 - b.top) / (vh * 0.30 + b.height)) * (words.length + 3);
      words.forEach((w, i) => setStyle(w, 'opacity', (0.2 + 0.8 * clamp01((at - i) / 3)).toFixed(2)));
    }
    if (near.has(tile)) {
      const b = tile.getBoundingClientRect(), p = clamp01((vh - b.top) / (vh + b.height));
      setStyle(rocket, 'transform', `translate3d(${((p - 0.5) * 0.62 * b.width).toFixed(1)}px, 0, 0)`);
    }
  }
  const poke = () => { if (near.size && !raf) raf = requestAnimationFrame(step); };
  const io = new IntersectionObserver((es) => { for (const e of es) near[e.isIntersecting ? 'add' : 'delete'](e.target); poke(); }, { rootMargin: '10% 0px' });
  io.observe(big); io.observe(tile);
  window.addEventListener('scroll', poke, { passive: true });
}
