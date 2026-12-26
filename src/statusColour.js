// A project's page opened by its own address, on a phone. At the very top of a page an iPhone's status bar shows the body's colour, one
// flat colour whatever the page has there (underBars.js); older iPhones and Android colour their bar by the theme-color tag. Either way it
// is the banner's own there, taken from its upper edge as this screen shows it, and the page's dark once the banner is on its way.
// (`object-fit: cover`, as projectArt.js has it. Not taken from there: that file, with its pictures' addresses, then went into a bundle shared by
// these pages and the home page, and Parcel left the addresses out of the home page's import map, so that didn't start at all.)
function covering(box, ratio) {
  const w = Math.max(box.width, box.height * ratio), h = w / ratio;
  return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w, h };
}

const DARK = '#0C0C0C'; // (body.project-details-page)
const PHONE = matchMedia('(hover: none) and (pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 500;

/** The mean colour of the banner's topmost rows, under its grey wash (styles.css, --wash). Where no single picture fills it, --top-edge. */
function topOf(hero) {
  const img = hero.querySelector(':scope > img, :scope > picture > img'), style = getComputedStyle(hero), ground = style.getPropertyValue('--top-edge').trim() || DARK;
  const wash = +style.getPropertyValue('--wash') || 0;
  if (!img?.naturalWidth) return ground;
  const box = hero.getBoundingClientRect(), r = img.getBoundingClientRect(), at = covering({ left: r.left, top: r.top, width: r.width, height: r.height }, img.naturalWidth / img.naturalHeight);
  const k = img.naturalWidth / at.w, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  c.width = 16; c.height = 1;
  try {
    x.drawImage(img, Math.max(0, (box.left - at.x) * k), Math.max(0, (box.top - at.y) * k), Math.min(img.naturalWidth, box.width * k), Math.max(1, 6 * k), 0, 0, 16, 1);
    const d = x.getImageData(0, 0, 16, 1).data, sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < 64; i += 4) if (d[i + 3] > 200) { n++; for (let j = 0; j < 3; j++) sum[j] += d[i + j]; }
    return n ? `rgb(${sum.map((v) => Math.round(v / n * (1 - wash) + 186 * wash)).join(' ')})` : ground;
  } catch { return ground; }
}

export function statusColour(hero) {
  if (!PHONE || !hero) return;
  const root = document.documentElement, tag = document.querySelector('meta[name=theme-color]'), top = topOf(hero);
  let shown = null;
  const set = () => {
    const colour = window.scrollY < 0.5 * hero.offsetHeight ? top : DARK;
    if (colour === shown) return;
    shown = colour;
    root.style.setProperty('--status', colour);
    if (tag) tag.content = colour;
  };
  root.classList.add('has-status'); // (styles.css: the body takes the colour, and the page's dark lies over it)
  set();
  window.addEventListener('scroll', set, { passive: true });
}
