// "What I craft" (section 4): its five lines are page text, in front of the scene, coloured as BEYOND PRETTY is
// (beyondSvgAnim.js): lines set right (left of the face, side by side) in BEYOND's reds, the rest in PRETTY's
// corals, each gradient running across its line from top left to bottom right.
//
// The lines are split into letters for their reveal (textAnimations.js), each letter a box with its own
// transform, and a gradient clipped to a parent's text doesn't reach letters drawn on their own layers. So each
// letter gets the line's gradient itself, sized to the whole line and shifted by the letter's place in it, which
// reads as one gradient across the line.

const BEYOND = ['#8A2118', '#D64A3E'];
const PRETTY = ['#F56A62', '#FFA2AB'];

function paintLine(line) {
  const chars = [...line.querySelectorAll('.char')];
  const targets = chars.length ? chars : [line];
  const align = getComputedStyle(line).textAlign;
  const [c0, c1] = align === 'right' || align === 'end' ? BEYOND : PRETTY;
  // offsetLeft/offsetTop leave the reveal's transforms out, so this holds mid-animation.
  const first = targets[0], last = targets[targets.length - 1];
  const x0 = first.offsetLeft;
  const w = Math.max(1, last.offsetLeft + last.offsetWidth - x0);
  const h = Math.max(1, first.offsetHeight);
  // Across the line, tipping down by its cap height (Anton's capitals: 0.86 of the size) over its length.
  const size = parseFloat(getComputedStyle(line).fontSize) || h;
  const angle = 90 + (Math.atan2(0.86 * size, w) * 180) / Math.PI;
  const image = `linear-gradient(${angle.toFixed(2)}deg, ${c0}, ${c1})`;
  for (const el of targets) {
    el.style.backgroundImage = image;
    el.style.backgroundSize = `${w}px ${h}px`;
    el.style.backgroundPosition = `${x0 - el.offsetLeft}px ${first.offsetTop - el.offsetTop}px`;
  }
  // Painted before the split, the line carried the gradient itself; left there it shows through beside the letters.
  if (chars.length && line.style.backgroundImage) {
    line.style.backgroundImage = line.style.backgroundSize = line.style.backgroundPosition = '';
  }
  line.classList.add('work-line--painted');
}

function init() {
  const h2 = document.querySelector('.content-section[data-section="4"] .work-wrapper .heading-h2');
  if (!h2) return;
  let raf = 0;
  const paint = () => {
    raf = 0;
    h2.querySelectorAll('.work-line').forEach(paintLine);
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(paint); };
  schedule();
  // Again once the letters are split (textAnimations.js), the fonts are in, and on every resize.
  new MutationObserver(schedule).observe(h2, { childList: true, subtree: true });
  document.fonts?.ready.then(schedule);
  window.addEventListener('resize', schedule, { passive: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
