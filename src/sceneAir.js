// A gust in the hair when the page moves fast: the Wind clip runs faster for a moment, then settles.
// Scroll speed is in screens per second, so it feels the same on any screen; up and down alike.
// Returns a multiplier for the wind's timeScale. Off with prefers-reduced-motion.
const GUST_FROM = 0.4;    // screens/s below which nothing happens
const GUST_FULL = 3.0;    // screens/s for a full gust
const GUST_MAX = 0.7;     // a full gust runs the wind this much faster (×1.7)
const ATTACK = 0.15, RELEASE = 1.1; // s

export function createSceneAir({ reduceMotionMQ } = {}) {
  let gust = 0;
  let lastY = null;
  return {
    get gust() { return gust; },
    update(dt, scrollY) {
      dt = Math.min(Math.max(dt || 0, 0), 0.1);
      if (lastY === null || dt === 0) { lastY = scrollY; return 1 + GUST_MAX * gust; }
      const speed = Math.abs(scrollY - lastY) / dt / (window.innerHeight || 1);
      lastY = scrollY;
      const target = reduceMotionMQ?.matches ? 0 : Math.min(1, Math.max(0, (speed - GUST_FROM) / (GUST_FULL - GUST_FROM)));
      gust += (target - gust) * (1 - Math.exp(-dt / (target > gust ? ATTACK : RELEASE)));
      return 1 + GUST_MAX * gust;
    },
  };
}
