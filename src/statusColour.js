// The colour of a project's banner beside what the browser has at the top of the screen.
// - A phone, a project's page opened by its own address: at the very top of a page an iPhone's status bar shows the body's colour, one flat
//   colour whatever the page has there (underBars.js); older iPhones and Android colour their bar by the theme-color tag. Either way it is
//   the banner's own there, from its upper edge as this screen shows it, and the page's dark once the banner is on its way.
// - A tablet (barColour.js): Safari's bar goes along with the banner as that scrolls away under it, row by row, then has the page's dark.
//   Over the home page tablet/projectBar.js asks for it.
import { barTakes } from './barColour.js';
import { readable } from './readPicture.js';

// (`object-fit: cover`, as projectArt.js has it. Not taken from there: that file, with its pictures' addresses, then went into a bundle shared by
// these pages and the home page, and Parcel left the addresses out of the home page's import map, so that didn't start at all.)
function covering(box, ratio) {
  const w = Math.max(box.width, box.height * ratio), h = w / ratio;
  return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w, h };
}

export const DARK = [12, 12, 12]; // (body.project-details-page)
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches, SMALL = Math.min(screen.width, screen.height) <= 500;
export const css = (c) => `rgb(${c.map(Math.round).join(' ')})`;

const pictureOf = (hero) => hero.querySelector(':scope > img, :scope > picture > img');
/** Wait for this before asking for its colours. */
export const bannerRead = (hero) => readable(pictureOf(hero)).catch(() => {});

/** The banner's mean colours from its upper edge down, n of them, under its grey wash (styles.css, --wash). Where no single picture fills it,
 *  --top-edge all the way. deep: only so many px of it. */
export function bannerRows(hero, n = 1, deep = hero.offsetHeight) {
  const img = pictureOf(hero), style = getComputedStyle(hero), wash = +style.getPropertyValue('--wash') || 0;
  const said = style.getPropertyValue('--top-edge').trim(), hex = /^#([\da-f]{6})$/i.exec(said), given = hex ? [0, 2, 4].map((k) => parseInt(hex[1].slice(k, k + 2), 16)) : (said.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  if (given.length === 3 || !img?.naturalWidth) return Array(n).fill(given.length === 3 ? given : DARK);
  const box = hero.getBoundingClientRect(), r = img.getBoundingClientRect(), at = covering({ left: r.left, top: r.top, width: r.width, height: r.height }, img.naturalWidth / img.naturalHeight);
  const k = img.naturalWidth / at.w, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  c.width = 32; c.height = n;
  try {
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, Math.max(0, (box.left - at.x) * k), Math.max(0, (box.top - at.y) * k), Math.min(img.naturalWidth, box.width * k), Math.max(1, deep * k), 0, 0, 32, n);
    const d = x.getImageData(0, 0, 32, n).data;
    return Array.from({ length: n }, (_, row) => {
      const sum = [0, 0, 0];
      let seen = 0;
      for (let i = row * 128; i < (row + 1) * 128; i += 4) if (d[i + 3] > 200) { seen++; for (let j = 0; j < 3; j++) sum[j] += d[i + j]; }
      return seen ? sum.map((v) => v / seen * (1 - wash) + 186 * wash) : DARK;
    });
  } catch { return Array(n).fill(DARK); }
}

const ROWS = 32;
/** For a tablet's bar: colourAt(y), what is under it with the page scrolled by y. (Lighter than the bar takes, it has the page's dark.) */
export function alongBanner(hero) {
  const rows = bannerRows(hero, ROWS), high = Math.max(1, hero.offsetHeight);
  return (y) => {
    const f = Math.max(0, y) / high * ROWS - 0.5, i = Math.max(0, Math.min(ROWS - 1, Math.floor(f)));
    if (y >= high) return DARK;
    const a = rows[i], b = rows[Math.min(ROWS - 1, i + 1)], t = Math.max(0, Math.min(1, f - i)), c = a.map((v, j) => v + (b[j] - v) * t);
    return barTakes(c) ? c : DARK;
  };
}

/** A project's page opened by its own address. */
export async function statusColour(hero) {
  if (!TOUCH || !hero) return;
  await bannerRead(hero);
  const root = document.documentElement, tag = document.querySelector('meta[name=theme-color]'), top = bannerRows(hero, 1, 6)[0];
  let along = SMALL ? null : alongBanner(hero), shown = null;
  const set = () => {
    const y = window.scrollY, colour = css(along ? along(y) : y < 0.5 * hero.offsetHeight ? top : DARK);
    if (colour === shown) return;
    shown = colour;
    root.style.setProperty('--status', colour);
    if (tag) tag.content = colour;
  };
  root.classList.add('has-status'); // (styles.css: the body takes the colour, and the page's dark lies over it)
  if (along) window.addEventListener('resize', () => setTimeout(() => { along = alongBanner(hero); set(); }, 300), { passive: true });
  set();
  window.addEventListener('scroll', set, { passive: true });
}
