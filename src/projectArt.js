// What of each project's card and banner is the same picture, and where: the card's picture lies in the banner's, w of the banner's own
// pixels wide, its left top at x, y. Found by matching the two (0.98 to 0.997 alike); the drawn ones (Axis, Enterprise) from their
// drawings. So a card can open into its banner with what it shows moving as one thing (flight.js). wide: the cards side by side and
// across the page; narrow: phones' (≤768px). ratio: the card's picture, width over height. h: how high it lies there, where that isn't by its
// ratio: Enterprise's banner has the card's chart stretched, so its places are the chart's (fitted to a third of a pixel).
// ground: what lies where the picture doesn't reach on the way.
// wash: the flat grey under the grain (styles.css, --wash, has the same numbers).
import neu from './assets/neu-banner.webp';
import song from './assets/song-banner.webp';
import remote from './assets/remote-banner.webp';
import guardian from './assets/guardian-banner.webp';
import axis from './assets/axis-full-banner.svg';
import enterprise from './assets/enterprise-full-banner.webp';
import enterpriseNarrow from './assets/enterprise-mobile-banner.webp';
import cells from './assets/cards/enterprise-cells.webp';
import ranges from './assets/cards/enterprise-ranges.webp';
import underCells from './assets/cards/enterprise-under-cells.webp';
import underRanges from './assets/cards/enterprise-under-ranges.webp';
import underCellsNarrow from './assets/cards/enterprise-under-cells-narrow.webp';
import underRangesNarrow from './assets/cards/enterprise-under-ranges-narrow.webp';

const NARROW = matchMedia('(width <= 768px)');

// Enterprise's heatmap and time ranges are the same in the card and the banner, but stand elsewhere, so they go by themselves (flight.js)
// over the ground without them. at: the piece in the banner { x, y, w, h }; card: the part of the card's drawing it is there (of: which,
// x, y: where in it, w: how wide); from: where it comes in from, where the card (phones') has none; crop: what of its picture it is, from
// the left, and how wide that is. (tools/cards/flight.mjs makes them.)
const cellsAt = (x) => ({ src: cells, at: { x, y: 466, w: 640, h: 245 } });
const rangesAt = (y, places, ofCard) => places.map((x, i) => {
  const [left, w] = [[0, 60], [96, 62], [192, 60], [284, 68], [384, 52], [470, 54]][i], INK = 373 + left; // (each with a little room round it)
  return { src: ranges, crop: [left, w, 524], at: { x: INK + x - [378.662, 475.398, 571.443, 663.913, 766.412, 854.506][i], y, w, h: 36 }, ...ofCard(i, INK, w) };
});
const CARD_RANGES = [227.162, 281.305, 334.74, 384.617, 444.506, 490.006], BANNER_RANGES = [378.662, 475.398, 571.443, 663.913, 766.412, 854.506];
const PARTS = {
  wide: [
    { src: underCells, ground: true, at: { x: 1533, y: 458, w: 655, h: 242 } }, { src: underRanges, ground: true, at: { x: 365, y: 542, w: 540, h: 52 } },
    { ...cellsAt(1541), card: { of: '.ent-cells', x: 0, y: 0, w: 640 } },
    ...rangesAt(550, BANNER_RANGES, (i, ink, w) => ({ card: { of: '.ent-range', x: ink + CARD_RANGES[i] - BANNER_RANGES[i] - 215, y: 0, w } })),
  ],
  narrow: [
    { src: underCellsNarrow, ground: true, at: { x: 935, y: 458, w: 454, h: 242 } }, { src: underRangesNarrow, ground: true, at: { x: 515, y: 578, w: 376, h: 52 } },
    { ...cellsAt(943), from: 'right' },
    ...rangesAt(586, [528.662, 592.602, 655.842, 715.515, 785.209, 840.506], () => ({ from: 'foot' })),
  ],
};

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
    ground: 'linear-gradient(#020501 50%, #040802)', eye: [0, 350], hero: 'project-details-hero--enterprise', partsWide: PARTS.wide, partsNarrow: PARTS.narrow, wash: 0.022,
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
  return { ...a, banner: (NARROW.matches && a.bannerNarrow) || a.banner, parts: NARROW.matches ? a.partsNarrow : a.partsWide, card: withHeight(NARROW.matches ? a.narrow : a.wide) };
}

/** Where a picture of this ratio lies in a box it covers (or as wide as `width` says, a share of the box): { x, y, w, h }. */
export function covering(box, ratio, width = 0) {
  const w = width ? box.width * width : Math.max(box.width, box.height * ratio), h = w / ratio;
  return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w, h };
}
