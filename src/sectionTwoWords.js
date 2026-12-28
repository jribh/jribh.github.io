// Section 2's words on the page: EYE CANDY as an SVG of its outline (the real text stays for screen readers), BEYOND and PRETTY from
// the designer's drawings, all whole; and the tagline's reveal. The scene has its own copies of the words (sceneText.js,
// phone/words.js), and the live one brings them in with the scroll (moltenWords.js); without a scene these are what is seen.
import { gsap } from 'gsap';
import beyondUrl from 'url:./assets/beyond_base.svg';
import prettyUrl from 'url:./assets/pretty_base.svg';
import { EYE_CANDY } from './eyeCandyPaths.js';
import { FILMED } from './layout.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PAD = 30; // room around the cap height in EYE CANDY's viewBox, for C's overshoot (styles.css, .eyecandy-svg; moltenWords.js)

function eyeCandy() {
  const heading = document.querySelector('.content-section[data-section="2"] .section-heading-eyecandy');
  if (!heading || heading.querySelector('.eyecandy-svg')) return;
  const label = document.createElement('span');
  label.className = 'eyecandy-label';
  label.textContent = heading.textContent.trim();
  const svg = document.createElementNS(SVG_NS, 'svg'), letters = document.createElementNS(SVG_NS, 'path');
  svg.setAttribute('class', 'eyecandy-svg');
  svg.setAttribute('viewBox', `0 ${-PAD} ${EYE_CANDY.width} ${EYE_CANDY.cap + 2 * PAD}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  letters.setAttribute('d', EYE_CANDY.outline);
  letters.setAttribute('fill', 'currentColor');
  svg.appendChild(letters);
  heading.textContent = '';
  heading.append(label, svg);
  heading.classList.add('section-heading-eyecandy--svg');
}

async function beyondPretty() {
  const container = document.getElementById('beyond-pretty-container');
  if (!container) return;
  const load = async (url, name, end) => {
    const svg = new DOMParser().parseFromString(await (await fetch(url)).text(), 'image/svg+xml').querySelector('svg');
    svg.classList.add(name);
    for (const stop of svg.querySelectorAll('linearGradient stop[offset="1"]')) stop.setAttribute('stop-color', end);
    return svg;
  };
  try {
    const words = await Promise.all([load(beyondUrl, 'beyond-svg', '#D64A3E'), load(prettyUrl, 'pretty-svg', '#FFA2AB')]);
    const layer = document.createElement('div');
    layer.className = 'bp-layer bp-layer--sharp';
    layer.append(...words);
    container.appendChild(layer);
  } catch (error) {
    console.error('BEYOND PRETTY did not load:', error);
  }
}

// The tagline comes last, as the words cool, and goes first on the way back.
const SHOW = 0.97, HIDE = 0.91; // how far section 2 has come up the screen (1: in place)
function tagline() {
  const line = document.querySelector('.content-section[data-section="2"] .section-tagline'), section = line?.closest('.content-section');
  if (!line || FILMED) return;
  let shown = false, place = null;
  const show = (on) => {
    if (on === shown) return;
    shown = on;
    gsap.to(line, { autoAlpha: +on, y: on ? 0 : 24, duration: on ? 1.1 : 0.5, ease: on ? 'expo.out' : 'power2.in', overwrite: 'auto' });
  };
  gsap.set(line, { autoAlpha: 0, y: 24 });
  const tick = () => {
    requestAnimationFrame(tick);
    if (window.__projectOverlayOpen) return;
    // (Layout is read at most twice a second: between other scripts' changes each read lays the page out again.)
    const now = performance.now(), vh = window.innerHeight, S = window.smoothScroll;
    if (!place || now - place.at > 500 || place.vh !== vh) {
      let top = 0;
      for (let n = section; n; n = n.offsetParent) top += n.offsetTop || 0;
      place = { at: now, vh, top };
    }
    const y = S && !S.isTouchDevice && typeof S.scrollCurrent === 'number' ? S.scrollCurrent : window.scrollY || 0;
    const s = 1 + (y - place.top) / vh;
    if (s >= SHOW) show(true); else if (s < HIDE) show(false);
  };
  requestAnimationFrame(tick);
}

const init = () => { eyeCandy(); beyondPretty(); tagline(); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
