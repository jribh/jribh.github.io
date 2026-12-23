// Contact: day comes up behind the head as it turns to face the visitor (the dawn reel); under it, the ways to write.
import dawnUrl from '../assets/phone/dawn.film';
import { Reel, drawPicture } from './film.js';
import { clamp01, smooth, follow, setStyle } from './motion.js';

export function contact(root, { reduced }) {
  const section = root.querySelector('.ph-dawn'), film = root.querySelector('.ph-dawn__film'), ctx = film.getContext('2d');
  const sky = root.querySelector('.ph-dawn__sky'), talk = root.querySelector('.ph-dawn__talk'), floor = root.querySelector('.ph-dawn__floor');
  const reel = new Reel(dawnUrl);
  let drawn = null, H = 1;
  const measure = () => { H = section.firstElementChild.clientHeight; };
  measure();
  function draw(p) {
    const t = clamp01(p / 0.92);
    const i = Math.round(t * Math.max(0, reel.count - 1));
    const pic = reel.count ? reel.seek(i) : null;
    if (pic && pic !== drawn) { drawn = pic; drawPicture(ctx, pic, null); }
    // The film's light climbs from -0.45 to 1.55 of its own height; the room's keeps just ahead of it.
    setStyle(sky, 'transform', `translate3d(0, ${((1 - clamp01(t * 1.12)) * H * 1.02 - H * 0.02 - clamp01(t * 1.12) * H * 1.15).toFixed(1)}px, 0)`);
    setStyle(floor, 'opacity', smooth(0.35, 0.7, t).toFixed(3));
    const up = smooth(0.18, 0.62, t);
    setStyle(talk, 'transform', `translate3d(0, ${((1 - up) * H * 0.4).toFixed(1)}px, 0)`);
    setStyle(talk, 'opacity', smooth(0.18, 0.36, t).toFixed(3));
  }
  const scroll = follow(section, { draw, resize: measure, still: reduced });
  reel.onframe = () => scroll.poke();
  // Fetched a couple of screens ahead.
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); reel.load(); } }, { rootMargin: '250% 0px' }).observe(section);

  // ---- copying the address
  const copy = root.querySelector('.ph-mail__copy');
  let back = 0;
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(copy.dataset.email); copy.textContent = 'Copied'; } catch { copy.textContent = 'Hold to copy'; }
    clearTimeout(back); back = setTimeout(() => { copy.textContent = 'Copy'; }, 2500);
  });

  // ---- the form: its script (and EmailJS) only once it is opened
  const details = root.querySelector('.ph-write');
  details.addEventListener('toggle', () => {
    if (!details.open || details.dataset.ready) return;
    details.dataset.ready = '1';
    const sdk = document.createElement('script');
    sdk.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
    sdk.onload = () => import('../contactForm.js');
    sdk.onerror = () => { delete details.dataset.ready; };
    document.head.appendChild(sdk);
  });
  // Until that is in, sending would reload the page.
  details.querySelector('form').addEventListener('submit', (e) => e.preventDefault());
}
