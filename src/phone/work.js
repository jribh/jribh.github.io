// The work: three posters that slide over one another. As one comes in its picture moves into place (Nexus: the tool slides
// up over its name; Axis: the rings close in; Enterprise: the line is drawn), and as the next one covers it, it sinks back a
// little. Transforms and opacities only, written for the two posters on screen, only while the page moves.
import { clamp01, smooth, setStyle } from './motion.js';

const ART = {
  nexus: (img, p, u) => setStyle(img, 'transform', `translate3d(${((1 - p) * 9 * u.w).toFixed(1)}px, ${((1 - p) * 0.16 * u.h).toFixed(1)}px, 0)`),
  axis: (img, p) => setStyle(img, 'transform', `scale(${(1.32 - 0.32 * p).toFixed(4)})`),
  enterprise: (img, p, u, shutter) => setStyle(shutter, 'transform', `translate3d(${(p * 1.02 * u.w * 100).toFixed(1)}px, 0, 0)`),
};

export function work(root, { reduced }) {
  const posters = [...root.querySelectorAll('.ph-poster')].map((el) => ({
    el, slot: el.parentElement, inner: el.querySelector('.ph-poster__in'), shade: el.querySelector('.ph-poster__shade'),
    img: el.querySelector('.ph-poster__art img'), shutter: el.querySelector('.ph-poster__shutter'), art: ART[el.dataset.project], top: 0,
  }));
  if (reduced) { posters.forEach((p) => { if (p.shutter) p.shutter.style.display = 'none'; }); return; }
  let u = { w: 1, h: 1 }, raf = 0, near = false;
  function measure() {
    u = { w: document.documentElement.clientWidth / 100, h: posters[0].el.offsetHeight };
    for (const p of posters) p.top = p.slot.getBoundingClientRect().top + window.scrollY;
  }
  function step() {
    raf = 0;
    const y = window.scrollY;
    posters.forEach((p, i) => {
      const enter = clamp01((y - p.top + u.h) / u.h); // 0 as its top edge comes in at the foot of the screen, 1 in place
      const next = posters[i + 1];
      const covered = next ? clamp01((y - next.top + u.h) / u.h) : 0;
      if (enter <= 0 && p.was === 0) return;
      if (covered >= 1 && p.was === 2) return;
      p.was = enter <= 0 ? 0 : covered >= 1 ? 2 : 1;
      p.art(p.img, smooth(0.25, 1.12, clamp01((y - p.top + u.h) / u.h / 1.12) * 1.12), u, p.shutter);
      setStyle(p.inner, 'transform', `translate3d(0, ${(-covered * 0.14 * u.h).toFixed(1)}px, 0)`);
      setStyle(p.shade, 'opacity', (covered * 0.55).toFixed(3));
    });
  }
  const poke = () => { if (near && !raf) raf = requestAnimationFrame(step); };
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) { measure(); poke(); } }, { rootMargin: '50% 0px' }).observe(root);
  window.addEventListener('scroll', poke, { passive: true });
  window.addEventListener('resize', () => { measure(); poke(); }, { passive: true });
}
