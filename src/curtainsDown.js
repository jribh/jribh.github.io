// CURTAINS DOWN at the foot of the page, on phones and tablets: the last thing it says, from margin to margin (phone.css). All else on
// the page rises into place; this comes down. A rail draws itself out from the middle, and the words drop from it as a curtain does:
// in folds as wide as the glass's reeds, those at the sides first and the middle last, each falling a hair too far and settling.
//
// Only transforms and one fade, run by the browser itself (element.animate), so a finger still scrolling doesn't disturb it. It
// starts when the words are in view and plays by itself, never along the scroll, which phones report in uneven steps.
const block = document.querySelector('.curtains-block'), words = block?.querySelector('.heading-h2');

const FOLD = 27;                 // px: about how wide one is (wider where there would be more than 24)
const RAIL = 420, AFTER = 170;   // ms: the rail's drawing, and how far into it the first fold drops
const FALL = 900, CLOSE = 360;   // ms: one fold's fall, and from the first fold's start to the last one's
const FADE = 520;                // ms: the folds' shading, once all hang

let stage = null, playing = [], down = false;

/** The curtain, up: a clipped box just over the words, and in it a strip for each fold with the words behind it. */
function hang() {
  if (stage) return;
  const w = words.offsetWidth, h = words.offsetHeight;
  if (!w) return;
  const pad = Math.ceil(h * 0.02); // (round letters stand a little over the line, and under it)
  const n = 2 * Math.max(6, Math.min(12, Math.round(w / FOLD / 2)));
  stage = document.createElement('div');
  stage.className = 'curtains-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText = `top:${-pad}px;height:${h + 2 * pad}px`;
  const rail = document.createElement('i'), cloth = document.createElement('div');
  rail.className = 'curtains-rail';
  cloth.className = 'curtains-cloth';
  for (let i = 0; i < n; i++) {
    // (Whole pixels, or a hair of the page shows between two folds.)
    const x = Math.round(i * w / n), fold = document.createElement('div'), copy = words.cloneNode(true);
    fold.className = 'curtains-fold';
    fold.style.cssText = `left:${x + 2}px;width:${Math.round((i + 1) * w / n) - x}px`;
    copy.style.cssText = `left:${-x}px;top:${pad}px;width:${w}px;height:${h}px;opacity:1`;
    fold.append(copy);
    cloth.append(fold);
  }
  stage.append(cloth, rail);
  block.append(stage);
}

/** Up again, once it is out of sight: it comes down anew for whoever comes back to the foot of the page. */
function raise() {
  for (const a of playing) a.cancel();
  playing = [];
  stage?.remove();
  stage = null;
  down = false;
  words.style.opacity = '0';
}

async function drop() {
  if (down) return;
  down = true;
  hang();
  if (!stage) { words.style.opacity = ''; return; }
  const [cloth, rail] = stage.children, folds = [...cloth.children], half = folds.length / 2;
  const run = (el, frames, options) => { const a = el.animate(frames, { fill: 'both', ...options }); playing.push(a); return a.finished; };
  stage.classList.add('is-on');
  run(rail, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: RAIL, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  const falls = folds.map((fold, i) => run(fold, [
    { transform: 'translateY(-102%)', easing: 'cubic-bezier(0.5, 0, 0.3, 1)' },
    { transform: 'translateY(1.6%)', offset: 0.68, easing: 'cubic-bezier(0.4, 0, 0.5, 1)' },
    { transform: 'translateY(-0.5%)', offset: 0.86, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' },
    { transform: 'none' },
  ], { duration: FALL, delay: AFTER + CLOSE * Math.min(i, folds.length - 1 - i) / (half - 1) }));
  try {
    await Promise.all(falls);
    // They hang: the words themselves are under the same words, and what fades is the folds' shading.
    words.style.opacity = '';
    await run(stage, [{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-out' });
  } catch { return; } // (raised meanwhile)
  playing = [];
  stage?.remove();
  stage = null;
}

if (words) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  words.style.opacity = '0';
  // Made ready a screen ahead; down once more than half of the words show; up once they are out of sight.
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !down && !reduced.matches) hang(); }, { rootMargin: '100% 0px' }).observe(block);
  new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    if (!e.isIntersecting) { if (down) raise(); return; }
    if (e.intersectionRatio < 0.55) return;
    if (!reduced.matches) drop();
    else if (!down) { down = true; words.style.opacity = ''; playing.push(words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' })); }
  }, { threshold: [0, 0.55] }).observe(words);
  // The screen turned: another size, so what hangs there is of the old one.
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return; // (Safari's bars)
    width = innerWidth;
    const was = down;
    raise();
    if (was) { down = true; words.style.opacity = ''; }
  });
}
