// What of each project's card and banner is the same picture, and where: the card's picture lies in the banner's, w of the banner's own
// pixels wide, its left top at x, y. Found by matching the two (0.98 to 0.997 alike); the drawn ones (Axis, Enterprise) from their
// drawings. So a card can open into its banner with what it shows moving as one thing (flight.js). wide: the cards side by side and
// across the page; narrow: phones' (≤768px). ratio: the card's picture, width over height. h: how high it lies there, where that isn't by its
// ratio: Enterprise's banner has the card's chart stretched, so its places are the chart's (fitted to a third of a pixel).
// wash: the flat grey under the grain (styles.css, --wash, has the same numbers).
import neu from './assets/neu-banner.webp';
import song from './assets/song-banner.webp';
import remote from './assets/remote-banner.webp';
import guardian from './assets/guardian-banner.webp';
import axis from './assets/axis-full-banner.svg';
import enterprise from './assets/enterprise-full-banner.webp';
import enterpriseNarrow from './assets/enterprise-mobile-banner.webp';

const NARROW = matchMedia('(width <= 768px)');

const ART = {
  'tata-neu': {
    hero: 'project-details-hero--grain', until: '#665fe8, #665de3, #7458a8, #ce97f7, #dca0ff', wash: 0.1,
    banner: { src: neu, size: [3002, 700] },
    wide: { w: 1000.6, x: 1062.5, y: -54.8, ratio: 1636 / 1227 }, narrow: { w: 1044.5, x: 978.6, y: -18.1, ratio: 542 / 375 },
  },
  'song-lyrics': {
    hero: 'project-details-hero--grain', until: '#320c44, #350d4b, #5b2984, #340e4b, #2d0941', wash: 0.1,
    banner: { src: song, size: [3002, 700] },
    wide: { w: 898.3, x: 1062.4, y: 19.7, ratio: 1369 / 1050 }, narrow: { w: 898.1, x: 1062.5, y: 19.8, ratio: 1173 / 900 },
  },
  'remote-touch': {
    hero: 'project-details-hero--grain', until: '#1b2952, #1e4258, #36577c, #273686, #233879', wash: 0.1,
    banner: { src: remote, size: [2360, 700] },
    wide: { w: 854.3, x: 753.4, y: 14.7, ratio: 1371 / 1050 }, narrow: { w: 854.3, x: 753.4, y: 14.7, ratio: 1371 / 1050 },
  },
  guardian: {
    hero: 'project-details-hero--grain', until: '#171b1e, #1b1f22, #252627, #1b1e21, #171b1e', wash: 0.067,
    banner: { src: guardian, size: [2562, 774] },
    wide: { w: 1106, x: 727.5, y: -36.2, ratio: 1370 / 1050 }, narrow: { w: 1106.8, x: 727.2, y: -37.4, ratio: 1200 / 920 },
  },
  axis: {
    hero: 'project-details-hero--axis', wash: 0.025, imgClass: 'project-details-hero__svg',
    banner: { src: axis, size: [2636, 2636] },
    wide: { drawn: '.axis-art', w: 1899, x: 901, y: 968, ratio: 1899 / 700 }, narrow: { w: 598.1, x: 1019, y: 1019, ratio: 1 },
  },
  enterprise: {
    ground: '#030700', hero: 'project-details-hero--enterprise', wash: 0.022,
    banner: { src: enterprise, size: [2188, 700] }, bannerNarrow: { src: enterpriseNarrow, size: [1389, 700] },
    wide: { drawn: '.ent-art', w: 3232, h: 700, x: 11.5, y: 0, ratio: 1899 / 700 }, narrow: { w: 1364.6, h: 555, x: -77.5, y: 59.6, ratio: 361 / 250 },
  },
  spacetime: { hero: 'project-details-hero--spacetime', wash: 0.085 },
  nexus: {},
};

const withHeight = (c) => c && { h: c.w / c.ratio, ...c };

/** A project's art as this window shows it. */
export function artOf(key) {
  const a = ART[key];
  if (!a) return null;
  return { ...a, banner: (NARROW.matches && a.bannerNarrow) || a.banner, card: withHeight(NARROW.matches ? a.narrow : a.wide) };
}

/** Where a picture of this ratio lies in a box it covers (or as wide as `width` says, a share of the box): { x, y, w, h }. */
export function covering(box, ratio, width = 0) {
  const w = width ? box.width * width : Math.max(box.width, box.height * ratio), h = w / ratio;
  return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w, h };
}
