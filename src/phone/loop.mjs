// The phones' and tablets' loop of the head (its film: tools/phone/film.mjs, which shoots it by this; the page takes some of the look aside back out: tilt.js).
export const SECONDS = 9;
const FROM = 4.5; // the loop starts here in the clip: at the look aside, which a blink goes with (head-lids.webp)
export const ASIDE = { right: -4.2, up: 0.9 }; // that look (degrees)
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const clip = (from) => (from + FROM) % SECONDS;
/** How far he looks aside, so many seconds into the film (0..1). */
export const aside = (from) => { const t = clip(from); return smooth(4.7, 5.6, t) * (1 - smooth(6.9, 8.2, t)); };
export const LOOP = (from) => {
  const t = clip(from);
  const p = t / SECONDS * Math.PI * 2;
  // Two breaths, the second a little shallower; the weight shifts by half a degree; one look aside, the eyes first.
  const breath = (0.5 - 0.5 * Math.cos(2 * p)) * (0.92 + 0.08 * Math.cos(p));
  const away = aside(from), eyes = smooth(4.55, 4.75, t) * (1 - smooth(6.7, 6.95, t));
  return {
    wind: t, breath,
    right: 0.5 * Math.sin(p + 0.6) + ASIDE.right * away,
    up: 0.35 * Math.sin(p + 2.1) + ASIDE.up * away,
    gaze: [-0.35 * (eyes - 0.75 * away), 0.12 * (eyes - 0.75 * away)],
  };
};
