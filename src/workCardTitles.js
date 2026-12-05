/**
 * Card headings open their letter spacing a touch on hover (styles.css, round 6). Wider letters can push a
 * line past its column and re-break the heading mid-hover. So the line breaks are fixed here, measured at the
 * hover spacing: each line becomes its own unbreakable span. At rest the lines are a little shorter and still
 * fit; on hover they're exactly what was measured. Re-measured when the window's width changes.
 */

const HOVER_TRACKING = '0.016em'; // keep in step with .wc-title's hover letter-spacing
const desktop = window.matchMedia('(width > 768px)');

function fixLines(title) {
  if (!title.dataset.text) title.dataset.text = title.textContent.replace(/\s+/g, ' ').trim();
  const words = title.dataset.text.split(' ').map((w) => {
    const s = document.createElement('span');
    s.className = 'wc-title__word';
    s.textContent = w;
    return s;
  });
  title.replaceChildren(...words.flatMap((s, i) => (i ? [' ', s] : [s])));
  title.style.transition = 'none';
  title.style.letterSpacing = HOVER_TRACKING;
  const lines = [];
  let top = null;
  words.forEach((s) => {
    if (s.offsetTop !== top) { lines.push([]); top = s.offsetTop; }
    lines[lines.length - 1].push(s.textContent);
  });
  title.style.letterSpacing = '';
  void title.offsetWidth; // settle the rest spacing before the transition comes back
  title.style.transition = '';
  title.replaceChildren(...lines.map((l) => {
    const s = document.createElement('span');
    s.className = 'wc-title__line';
    s.textContent = l.join(' ');
    return s;
  }));
}

function fixAll() {
  if (!desktop.matches) return;
  document.querySelectorAll('.work-cards .wc-title').forEach(fixLines);
}

let lastWidth = window.innerWidth;
let timer;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(timer);
  timer = setTimeout(fixAll, 150);
});

(document.fonts ? document.fonts.ready : Promise.resolve()).then(fixAll);

/* Phones: each card's words come in once as the card scrolls into view (styles.css, round 7). */
const phone = window.matchMedia('(width <= 768px)');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const cards = document.querySelector('.work-cards');
if (cards && phone.matches && !calm.matches && 'IntersectionObserver' in window) {
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      seen.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -18% 0px' });
  document.querySelectorAll('.work-cards .work-card-mobile').forEach((m) => seen.observe(m));
  document.querySelectorAll('.work-cards').forEach((c) => c.classList.add('wc-reveal'));
}
