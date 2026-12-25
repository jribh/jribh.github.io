// What the scroll does to the scene, from where the page is: the glass's frost and the width of its reeds, where the pane
// stands, section 2's sun. Plain numbers, no 3D: the scene (main.js) and the phones' filmed one (phone/scene.js) both read
// them here, so the two keep the same time.
import { WHOLE_GLASS } from './layout.js';

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const offsetTop = (node) => { let t = 0; for (let n = node; n; n = n.offsetParent) t += n.offsetTop || 0; return t; };

// Where the sections are, for everything the scroll drives here. Read from layout at most every 500 ms, and at
// once on a resize: other scripts write styles every frame, and reading offsetTop after them made the browser lay
// the page out again in the middle of each frame. The page's height only changes as images and fonts arrive,
// which half a second covers.
const _layout = { at: -1e9, w: 0, h: 0, n: 0, top: [], height: [], pageTop: [], cards: [], enterpriseRight: 0, catsBottom: NaN, talkTop: NaN };
export function pageLayout() {
  const now = performance.now();
  if (_layout.n && now - _layout.at < 500 && _layout.w === window.innerWidth && _layout.h === window.innerHeight) return _layout;
  _layout.at = now; _layout.w = window.innerWidth; _layout.h = window.innerHeight;
  const sections = document.querySelectorAll('.content-section');
  _layout.n = sections.length;
  _layout.top = []; _layout.height = []; _layout.pageTop = [];
  sections.forEach((el) => {
    _layout.top.push(el.offsetTop);
    _layout.height.push(el.offsetHeight);
    _layout.pageTop.push(offsetTop(el));
  });
  const right = sections[2] && sections[2].querySelector('.enterprise-right');
  _layout.enterpriseRight = right ? offsetTop(right) : NaN;
  _layout.cards = Array.from(document.querySelectorAll('.work-cards .work-card'), (el) => { // Work's cards: the switch over them (cardAt)
    const top = offsetTop(el);
    let left = 0;
    for (let n = el; n; n = n.offsetParent) left += n.offsetLeft || 0;
    return { top, bottom: top + el.offsetHeight, left, right: left + el.offsetWidth };
  });
  const cats = document.querySelector('.big-cats-grid'); // the end of Work: afterWorkTimeline
  _layout.catsBottom = cats ? offsetTop(cats) + cats.offsetHeight : NaN;
  const talk = document.querySelector('#contact .contact-heading-wrapper'); // LET'S TALK: updateSection6Effects
  _layout.talkTop = talk ? offsetTop(talk) : NaN;
  return _layout;
}

/** How far down the page is, for the glass and the rest: 0 the top, 1/3 screen 2, 2/3 screen 3 (while it lasts), 1 from Work on. */
export function progressForScroll(y, L, vh) {
  const section1End = L.top[0] + L.height[0];
  const section2End = L.top[1] + L.height[1];
  const section3Start = L.top[2];
  const section3End = L.top[2] + L.height[2];
  
  // Determine scroll progress based on actual section positions
  // We maintain the original 0-1 range for sections 1-4, then extend for sections 5-6
  let scrollProgress = 0;
  
  if (y <= section1End) {
    // Section 1 -> 2 transition (0 to 1/3)
    scrollProgress = (y / section1End) * (1/3);
  } else if (y <= section2End) {
    // Section 2 -> 3 transition (1/3 to 2/3)
    const progressInSection2 = (y - section1End) / (section2End - section1End);
    scrollProgress = (1/3) + (progressInSection2 * (1/3));
  } else if (y <= section3End) {
    // Within section 3 - keep at 2/3 until near the end
    // Only start the transition to section 4 in the last 100vh of section 3
    const transitionZoneHeight = Math.min(vh, section3End - section3Start);
    const transitionStart = section3End - transitionZoneHeight;
    
    if (y < transitionStart) {
      // Still in section 3, before transition zone
      scrollProgress = 2/3;
    } else {
      // In transition zone - section 3 -> 4 (2/3 to 1)
      const progressInTransition = (y - transitionStart) / transitionZoneHeight;
      scrollProgress = (2/3) + (progressInTransition * (1/3));
    }
  } else {
    scrollProgress = 1.0; // from Work on
  }
  
  return Math.min(scrollProgress, 1.0);
  
}

// How frosted the glass is, by where the page is (scroll progress: 0 top, 1/3 screen 2, 2/3 screen 3, 1 beyond).
// Light on the landing screen, where the head and its hair are the subject and the reeds should stay crisp; deeper on the
// way through section 2 (the glass itself halves it by the edge of the sun); deepest where the glass covers the face
// behind screen 3's copy, so it reads calm, and so to the end of the page. Each stretch eases in and out, so the frost
// holds while a screen rests.
const FROST_KEYS = [[0, 0.16], [1 / 3, 0.4], [2 / 3, 0.58], [1, 0.62]];
export function frostForScroll(p) {
  for (let i = 1; i < FROST_KEYS.length; i++) {
    const [p0, f0] = FROST_KEYS[i - 1], [p1, f1] = FROST_KEYS[i];
    if (p <= p1) {
      const t = clamp01((p - p0) / (p1 - p0));
      return f0 + (f1 - f0) * t * t * (3 - 2 * t);
    }
  }
  return FROST_KEYS[FROST_KEYS.length - 1][1];
}

// The reeds' width breathes with the page: × this, per .content-section in order through Work (home, eye candy, about,
// work). Wider on the way into section 2, back to the landing screen's for the copy of screen 3, and a touch finer on the
// way into Work (as its veil rises). It holds while a section rests and changes over the scroll between two (eased), so
// the glass seems to settle into each screen. (A constant width was tried: the user missed the change.)
// After Work (afterWorkTimeline) the reeds widen as the glass goes behind the face, and keep widening, ever more
// slowly, until they come to rest just before the end of the page: by FLUTE_TAIL in all.
const FLUTE_SCALES = [1.0, 1.22, 1.0, 0.92];
const FLUTE_TAIL = 0.32;
export function fluteScaleForScroll(y, L, vh, T) {
  if (T && y > T.leave) {
    const s = clamp01((y - T.leave) / Math.max(1, T.end - T.leave));
    const r = (T.behind - T.leave) / Math.max(1, T.end - T.leave); // the move behind the face, as a part of it
    // Eases in, then slows all the way to the end (a cubic ease-out): about two thirds of the change while the
    // glass leaves the face, the rest over contact.
    const f = (1 - Math.pow(1 - s, 3)) * smooth(0, Math.max(1e-3, 0.5 * r), s);
    return FLUTE_SCALES[FLUTE_SCALES.length - 1] + FLUTE_TAIL * f;
  }
  let prev = null;
  for (let i = 0; i < L.n && i < FLUTE_SCALES.length; i++) {
    const top = L.top[i], last = top + Math.max(0, L.height[i] - vh);
    const v = FLUTE_SCALES[i];
    if (prev && y < top) {
      const t = clamp01((y - prev.at) / Math.max(1, top - prev.at));
      return prev.v + (v - prev.v) * t * t * (3 - 2 * t);
    }
    if (y <= last) return v;
    prev = { at: last, v };
  }
  return prev ? prev.v : 1;
}

export function getGlassModeForProgress(scrollProgress) {
  // Phones and portrait tablets (layout.js WHOLE_GLASS): the pane is whole (uWhole, no split), coming up on the way into
  // screen 3 like the split one. The shader eases it (smoothstep).
  if (WHOLE_GLASS.matches) {
    const t = clamp01((scrollProgress - 1/3) * 3);
    return { splitScreen: t > 0, boundary: 0.5, effectProgress: t, rightSideProgress: 1.0 };
  }
  if (scrollProgress <= 1/3) {
    // First third: transitioning from page 1 to page 2
    // No glass effect yet
    return {
      splitScreen: false,
      boundary: 0.5,
      effectProgress: 0.0,
      rightSideProgress: 0.0
    };
  } else if (scrollProgress <= 2/3) {
    // Second third: transitioning from page 2 to page 3
    // Left side gets glass effect
    const localProgress = (scrollProgress - 1/3) * 3.0; // Normalize to 0-1 for this transition
    return {
      splitScreen: true,
      boundary: 0.5, // Split at 50% (left half gets effect)
      effectProgress: localProgress,
      rightSideProgress: 0.0 // Right side has no effect yet
    };
  } else {
    // Final third: transitioning from page 3 to page 4
    // Right side gradually gets glass effect while left side maintains full effect
    const localProgress = (scrollProgress - 2/3) * 3.0; // Normalize to 0-1 for this transition
    return {
      splitScreen: true, // Keep split-screen mode
      boundary: 0.5, // Keep boundary at 50%
      effectProgress: 1.0, // Left side maintains full effect
      rightSideProgress: localProgress // Right side gradually gets effect
    };
  }
}

// From the end of Work to the end of the page (scroll positions, px). The empty stretch after Work (section 4 in
// DOM order, .content-section--interlude) is where the glass leaves the face:
// - The head comes back into focus as the stretch's top passes the middle of the screen (index.js), and Work's
//   veil lifts with it; the glass still covers the face, as it did behind About's copy, until the drawings of big
//   cats (the end of Work) are mostly gone: their bottom edge 0.4 of a screen from the top of the screen
//   (leave; without them, the stretch's top 0.45 of a screen from the top).
// - It then moves behind the face (uPaneBehind, which blends: the face comes clear of the reeds as through
//   a pane drawn back) and the reeds widen (fluteScaleForScroll), by behind. The head's follow of the cursor is
//   freed as it goes (_faceClear, in moveJoint).
// - Over the latter part of that and a little after (landingFrom..landingTo), the glass turns into the landing
//   screen's (clear down the middle), which contact keeps. The head turns for contact with the scroll, from
//   just before LET'S TALK comes into view (updateSection6Effects).
// - end: just before the bottom of the page, where the reeds stop widening.
export function afterWorkTimeline(L, vh) {
  const top = L.top[4];
  const leave = Number.isFinite(L.catsBottom) ? L.catsBottom - 0.4 * vh : top - 0.45 * vh;
  // The move behind the face: shorter on phones, where the stretch is too (styles.css, .content-section--interlude).
  // The stretch's height is set so that contact's LET'S TALK comes up as the glass settles (landingTo).
  const behind = leave + (window.innerWidth <= 768 ? 0.3 : 0.7) * vh;
  const last = L.n - 1;
  const pageEnd = L.top[last] + L.height[last] - vh;
  return {
    leave, behind,
    landingFrom: leave + 0.6 * (behind - leave),
    landingTo: behind + 0.25 * vh,
    end: Math.max(behind + 0.5 * vh, pageEnd - 0.05 * vh),
  };
}

// The sun of section 2 (iridescence.js): a disc behind the head, from the scroll. In screen heights: x from the middle, y from
// the bottom.
// - Coming in it rises from behind the shoulders (where the home screen's red glow is) to behind the head as section 2 comes
//   into view, framing the head as in an eclipse, and grows until the whole screen is inside it, just before the section is
//   in place.
// - Going out it climbs off the top, faster than the page: its lower edge crosses the screen as section 3 comes in, and is
//   gone by the time DESIGNER's red type is up, which so lands on dark.
// - shift: how far the lamps have been carried up over the head (screens).
const SUN = {
  from: 0.10, full: 0.86, grow: 1.7,      // where it starts and has everything (screens scrolled into view), how its growth gathers
  low: 0.30, high: 0.58,                  // its middle, as it starts and behind the head
  margin: 0.46,                           // how far past the screen's corners it ends: the head's light lags its edge (IRID_LAG)
  outFrom: 0.0, outTo: 0.66, sky: 0.9,
};
export const newSun = () => ({
  x: 0, y: 0, r: 0, lag: 1, shift: -1, share: 0, full: false, none: true, entry: false,
  // Whether it is behind a point of the page (sceneTheme.js): h up the screen (0 bottom .. 1 top), x to either side of its
  // middle (0) as far as its edge (1).
  half: 1, mid: 0, reach: 0,
  covers(h, x) { return !this.none && Math.hypot(x * this.half, h - this.mid) < this.reach; },
});
/** Z: a newSun(), written in place; y: the scroll; vw, vh: the screen; canvasH: the canvas's height, which can be more (px). */
export function sunForScroll(Z, y, L, { vw, vh, canvasH = vh }) {
  const S = SUN;
  if (L.n < 3) { Z.none = true; Z.entry = Z.full = Z.between = false; Z.share = 0; return Z; }
  const sIn = (y - L.top[1]) / vh;           // -1 as section 2 comes into view .. 0 in place
  const sOut = (y - (L.top[2] - vh)) / vh;   // 0 as section 3 comes into view .. 1 in place
  Z.between = sIn > -0.995 && sIn < -0.005;
  // On the canvas, which can be taller than the screen (portrait phones: handleResize).
  const H = Math.max(1, canvasH), k = vh / H;
  const half = 0.5 * vw / vh;
  const grown = clamp01((sIn + 1 - S.from) / (S.full - S.from)), gone = clamp01((sOut - S.outFrom) / (S.outTo - S.outFrom));
  const all = Math.hypot(half, Math.max(S.high, 1 - S.high)) + S.margin; // the radius that has every corner
  const r = all * Math.pow(grown, S.grow);
  let cy = S.low + (S.high - S.low) * smooth(0, 0.6, grown);
  // Out: until its lowest point is off the top (its corona with it).
  cy += (1.35 + r - S.high) * gone;
  Z.lag = 1 - smooth(0, 0.12, gone); // the head's light: behind the edge on the way in, with it on the way out
  Z.x = 0; Z.y = 1 - (1 - cy) * k; Z.r = r * k;
  Z.shift = k * S.sky * (sIn < 0 ? Math.max(-1.1, sIn) : Math.min(1.1, Math.max(0, sOut)));
  Z.full = grown >= 1 && gone <= 0;
  Z.none = grown <= 0 || gone >= 1;
  Z.entry = gone <= 0; // section 1, the way into section 2 and section 2 itself: not yet on the way out
  // How much of the picture it has: by the head, where the eye is.
  Z.share = Z.none ? 0 : Z.full ? 1 : smooth(0.10, 0.60, r - 0.10) * (1 - smooth(0.25, 0.75, cy - r));
  Z.half = half; Z.mid = cy; Z.reach = r; // (covers: on the screen, where the page's pieces are, not the canvas)
  return Z;
}

// Contact beside its form (two columns): the scene slides right, from just before LET'S TALK comes into view (its top
// SHIFT_FROM screens down the screen) to contact's top reaching the top of the screen, where the nav's jump to it lands.
const SHIFT_FROM = 1.05;
/** How far of the way, 0..1. */
export function contactShift(y, L, vh) {
  const contactTop = L.top[L.n - 1];
  const from = (Number.isFinite(L.talkTop) ? L.talkTop : contactTop) - SHIFT_FROM * vh;
  return smooth(from, Math.max(from + 0.5 * vh, contactTop), y);
}
/** All the way, in the scene's units, on a picture this many wide: 10 on 16:10 and wider, into the middle of the space beside the
 *  form; on narrower screens (4:3 tablets) the same share of the width, or the head ran off the right edge. */
export const contactShiftUnits = (wide) => Math.min(10, 0.195 * wide);
