// The scene's quality levels (src/quality.js) against made-up devices: node tools/quality-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/quality.js', import.meta.url), 'utf8');
const { createQuality, LEVELS } = await import('data:text/javascript,' + encodeURIComponent(src));

/** gpu: ms a frame at the first level (a function of the time in s, or a number); cpu: ms whatever the level; hz: the screen. */
function device({ gpu, cpu = 1, hz = 60, seconds = 60, start = 0, scrolling = () => false }) {
  const q = createQuality({ start, still: true }), tick = 1000 / hz, log = [];
  let now = 0, level = q.level, late = 0;
  while (now < seconds * 1000) {
    const g = typeof gpu === 'function' ? gpu(now / 1000) : gpu;
    const work = Math.max(cpu, g * LEVELS[level].cost) * (1 + 0.04 * Math.sin(now * 12.9898));
    late = Math.max(0, late + work - tick);            // a queue of a frame or so, as browsers keep
    const ms = work > tick ? work : tick;
    now += ms;
    const to = q.frame(ms, { now, scrolling: scrolling(now / 1000) });
    if (to === 'still') { log.push([Math.round(now / 1000), 'still']); return { log, end: 'still' }; }
    if (to !== level) { level = to; log.push([Math.round(now / 1000), level]); }
  }
  return { log, end: level };
}
const check = (name, r, ok) => { console.log(`${ok(r) ? 'ok  ' : 'FAIL'} ${name}: ends at ${r.end}, ${JSON.stringify(r.log)}`); assert(ok(r), name); };

check('a fast PC, 60 Hz', device({ gpu: 3 }), (r) => r.end === 0 && !r.log.length);
check('a fast PC, 240 Hz', device({ gpu: 3, hz: 240 }), (r) => r.end === 0 && !r.log.length);
check('just fast enough', device({ gpu: 16 }), (r) => r.end === 0 && !r.log.length);
check('a little too slow', device({ gpu: 20 }), (r) => [1, 2].includes(r.end) && r.log.length <= 6);
check('an old laptop', device({ gpu: 30 }), (r) => r.end === 3 && r.log[0][0] <= 5);
check('a very old laptop', device({ gpu: 60, seconds: 90 }), (r) => r.end >= 4 && r.end !== 'still');
check('nothing helps but the still', device({ gpu: 700 }), (r) => r.end === 'still' && r.log.at(-1)[0] >= 8);
check('slow for ten seconds, then fine', device({ gpu: (t) => (t > 5 && t < 15 ? 30 : 9), seconds: 90 }), (r) => r.end === 0);
check('battery saver, 30 Hz', device({ gpu: 6, hz: 30, seconds: 120 }), (r) => r.end === 0 && r.log.length <= 4);
check('a 50 Hz screen', device({ gpu: 6, hz: 50, seconds: 120 }), (r) => r.end === 0 && r.log.length <= 4);
check('a slow processor', device({ gpu: 6, cpu: 40, seconds: 120 }), (r) => r.end === 0 && r.log.length <= 4);
check('scrolling all the while', device({ gpu: 22, seconds: 20, scrolling: () => true }), (r) => r.end === 1);
check('scrolling, and far too slow', device({ gpu: 45, seconds: 20, scrolling: () => true }), (r) => r.end >= 2);
check('a return visit', device({ gpu: 30, start: 3 }), (r) => r.end === 3 && r.log.length <= 4);
console.log('all fine');
