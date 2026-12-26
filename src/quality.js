// How finely the scene is drawn, from how well this device keeps up with it.
//
// A ladder of levels, from the full picture down. Each step gives up what is least missed for what it saves: first the edge
// smoothing and a few sparks, then resolution, last every second frame of the scene (the page still scrolls at the screen's
// full rate). Below the ladder there is a still picture of the head (stillScene.js), for a device that can't draw the scene
// at any size: it has to be hopeless on the lowest level, for a good while.
//
// This only decides; main.js measures, applies and draws. tools/quality-test.mjs runs it against made-up devices.

/** cost: what a frame takes, as a share of the first level's (measured on an integrated GPU, 1440x900). */
export const LEVELS = [
  { name: 'Ultra', res: 1, touchRes: 1, fine: true, quick: false, sparks: 0, every: 1, cost: 1 },
  { name: 'High', res: 1, touchRes: 1, fine: true, quick: true, sparks: 1, every: 1, cost: 0.89 },
  { name: 'Medium', res: 0.85, touchRes: 0.9, quick: true, sparks: 1, every: 1, cost: 0.69 },
  { name: 'Low', res: 0.72, touchRes: 0.8, quick: true, sparks: 2, every: 1, cost: 0.53 },
  { name: 'Lowest', res: 0.6, touchRes: 0.7, quick: true, sparks: 3, every: 1, cost: 0.4 },
  { name: 'Lowest, half rate', res: 0.6, touchRes: 0.7, quick: true, sparks: 3, every: 2, cost: 0.2 },
];
const HALF = LEVELS.length - 1;

const SLOW = 18.4;       // ms a frame: slower than this (54 fps) for a while and it steps down
const GOOD = 17.4;       // ... and at this or better it may step up. (A 60 Hz screen never shows better than 16.7: asking for
                         // more, as this used to, left the picture soft for the rest of the visit after one slow moment.)
const AIM = 16.9;        // what a step down goes for
const PLENTY = 10;      // a step up goes on to the next while it would still take less than this
const BAD = 26;          // slow enough not to wait for the scroll to rest
const HALF_FROM = 24;    // the half rate is for less than 41 fps at the lowest resolution
const HOPELESS = 66;     // under 15 fps at the last level...
const STUCK = 125;       // ... or under 8 where stepping down made no difference
const HOPELESS_FOR = 8000;
const WINDOW = 1500;     // ms of frames looked at
const DOWN_AFTER = 1800, UP_AFTER = 8000, BETWEEN = 1300;
const TRIAL = 12000;     // a step up counts as held after this long
const TRIES = 2;         // failed steps up before it stays where it is

export function createQuality({ start = 0, still = false } = {}) {
  let level = Math.max(0, Math.min(HALF, start | 0));
  let frames = [], span = 0;
  let slowFor = 0, goodFor = 0, hopelessFor = 0;
  let changedAt = -Infinity, wait = UP_AFTER, fails = 0, top = 0;
  let trial = null;   // the last step up, while it isn't sure
  let probe = null;   // where stepping down began, to see whether it does any good
  let futile = 0;     // ms a frame when it turned out that it doesn't
  const clear = () => { frames = []; span = 0; slowFor = 0; goodFor = 0; };
  const go = (to, now) => { level = to; changedAt = now; hopelessFor = 0; clear(); return level; };

  /** Mean ms a frame lately, without the odd held-up one (a shader being built, a picture decoded). */
  function pace() {
    const s = [...frames].sort((a, b) => a - b), n = Math.max(1, Math.floor(s.length * 0.95));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += s[i];
    return sum / n;
  }

  /**
   * One frame of `ms`. scrolling: the page moves (a change of size would show). settled: the intro is over.
   * @returns {number|'still'} the level to draw at
   */
  function frame(ms, { now, scrolling = false, settled = true }) {
    if (ms > 4000) { clear(); return level; } // (a computer that slept)
    frames.push(ms); span += ms;
    while (frames.length > 3 && span - frames[0] > WINDOW) span -= frames.shift();
    if (span < WINDOW * 0.6 || frames.length < 3) return level;
    const mean = pace();

    hopelessFor = settled && (mean > HOPELESS && level === HALF || mean > STUCK && futile) ? hopelessFor + ms : 0;
    if (still && hopelessFor > HOPELESS_FOR) return 'still';
    slowFor = mean > SLOW ? slowFor + ms : 0;
    goodFor = mean <= GOOD ? goodFor + ms : 0;
    if (trial && now - trial.at > TRIAL) { trial = null; wait = UP_AFTER; }
    if (now - changedAt < BETWEEN) return level;
    if (scrolling && mean < BAD) { // (the step that leaves the size alone doesn't show, so it needn't wait)
      if (level === 0 && slowFor >= DOWN_AFTER && !futile && !trial) { probe = { level, mean }; return go(1, now); }
      return level;
    }

    if (slowFor >= DOWN_AFTER) {
      if (trial) { // the last step up was one too many
        const back = trial.from;
        trial = null; wait *= 4;
        if (++fails >= TRIES) top = back;
        return go(back, now);
      }
      if (futile && mean < futile * 1.3) return level;
      futile = 0;
      // Did the steps so far help? If not, something else holds the page up (a battery saver's 30 fps, a busy processor):
      // back to where it was, and leave it.
      if (probe && LEVELS[level].cost <= 0.75 * LEVELS[probe.level].cost && mean > 0.9 * probe.mean) {
        futile = mean;
        const back = probe.level;
        probe = null;
        return go(back, now);
      }
      if (level >= HALF || (level === HALF - 1 && mean < HALF_FROM)) return level;
      if (!probe) probe = { level, mean };
      let to = level + 1;
      while (to < HALF - 1 && mean * LEVELS[to].cost / LEVELS[level].cost > AIM) to++;
      return go(to, now);
    }
    if (goodFor >= wait && level > top) {
      trial = { from: level, at: now };
      probe = null;
      let to = level - 1; // (several at once where a fast screen shows there is plenty of time)
      while (to > top && mean * LEVELS[to - 1].cost / LEVELS[level].cost < PLENTY) to--;
      return go(to, now);
    }
    if (goodFor > 3000) probe = null;
    return level;
  }

  return {
    frame, clear,
    get level() { return level; },
    get pace() { return frames.length ? pace() : 0; },
    force(i) { trial = probe = null; top = level = Math.max(0, Math.min(HALF, i | 0)); clear(); return level; },
  };
}

// The level this device came to rest at, for its next visit: it starts there rather than find it out again. (It still tries
// a step up, so nothing is held against it for good.)
const KEY = 'scene-quality', DAYS = 7;
export function savedLevel(pixels) {
  try {
    const [level, px, at] = (localStorage.getItem(KEY) || '').split('@').map(Number);
    return Date.now() - at < DAYS * 864e5 && Math.abs(px / pixels - 1) < 0.25 && LEVELS[level] ? level : 0;
  } catch { return 0; }
}
export function saveLevel(level, pixels) {
  try {
    if (level > 0) localStorage.setItem(KEY, `${level}@${Math.round(pixels)}@${Date.now()}`);
    else localStorage.removeItem(KEY);
  } catch { /* private mode */ }
}
