// Phones that can: the real head (liveHead.js) stands in for its film (scene.js), in every light, at rest and while the page scrolls. It is fetched, with the
// 3D library, once the page is there, and made ready once he has something to answer to (the phone's tilt: tilt.js): until then the film
// shows the same. The film stays for phones that can't, and wherever he isn't ready yet.
//
// Which phones can is measured, not guessed by their names: how long their graphics chip takes for his picture, and then, for as long as he is there,
// how many frames come late. One that fails keeps the film from then on (a week).
//
// ?head=live has him whatever the phone, with a readout (live1.25: a picture so much finer); ?head=film never. ?head=live&full: a trial, he is drawn at every frame
// of the screen (60 a second at most) also while nothing moves but his hair and his breath; else 30 a second then, as the film.
import { LOOP, aside } from './loop.mjs';

const ask = new URLSearchParams(window.location.search).get('head') || '', given = /^live([\d.]*)$/.exec(ask);
/** Asked for by the address: whatever the phone, and with a readout. */
export const LIVE_ASKED = !!given;
const FULL = LIVE_ASKED && new URLSearchParams(window.location.search).has('full');
const SCALE = Math.max(0.5, Math.min(2, +given?.[1] || 1));

const COMES = 0.3, GOES = 0.2; // s: the two fade into each other. They show the same moment in the same pose: nothing should be seen of it.
const QUICK = 8;               // ms his picture may take, at most (a frame has 16.7, and the page around him needs some of them)
const WATCH = { frames: 240, late: 24, gap: 24, strikes: 2 }; // so many late frames (ms) in so many, twice running: too much for this phone
const STORE = 'real-head', FOR = 7 * 864e5;

/** Whether this phone is worth trying. */
function may() {
  if (ask === 'film') return false;
  const net = navigator.connection;
  if (net?.saveData || /2g|3g/.test(net?.effectiveType || '') || navigator.deviceMemory < 4) return false;
  try { const [until, no] = JSON.parse(localStorage.getItem(STORE) || '[0]'); return !(no && until > Date.now()); } catch { return true; }
}
export const LIVE_MAY = LIVE_ASKED || may();
const never = () => { try { localStorage.setItem(STORE, JSON.stringify([Date.now() + FOR, 1])); } catch { /* (private windows) */ } };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createLive() {
  let head = null, asked = false, share = 0, failed = '', took = 0, speed = 0, still = 0, count = 0, late = 0, strikes = 0, leaving = false, again = false, draws = 0, drew = false, tired = false;
  /** Waits until the page has stood still for a moment. */
  const calm = async () => { do await sleep(120); while (still < 300 && head); };
  function giveUp(why) { failed = why; leaving = true; if (!LIVE_ASKED) never(); }
  return {
    /** How much of it shows, 0..1. */
    get share() { return share; },
    /** Whether he may turn as far as the real head can. */
    get whole() { return share >= 1 && !leaving; },
    get status() { return { ready: !!head, lights: head ? [...head.has] : [], failed, share: +share.toFixed(2), took: +took.toFixed(1), speed: +speed.toFixed(1), size: head?.size }; },
    /** How often he has been drawn. */
    get draws() { return draws; },
    get rate() { return !FULL ? '30 at rest' : tired ? 'full was too much: 30 at rest' : 'full rate'; },
    /** Whether he wants the next frame too, though nothing else moves. Asked once after each frame: not where he wasn't in it. */
    more() { const was = drew; drew = false; return FULL && !tired && was && share >= 1 && !leaving; },
    get head() { return head; },
    /** Has its files on their way. */
    async ahead() { try { await (await import('./liveHead.js')).fetchAhead(); } catch { /* (asked for again when he is wanted) */ } },
    /** Makes him ready, out of sight: the dark light first, then the others while the page stands still. */
    async load(gl, meta) {
      if (asked) return;
      asked = true;
      try {
        const { createLiveHead } = await import('./liveHead.js'), made = await createLiveHead({ gl, meta, scale: SCALE });
        speed = made.time();
        if (gl.isContextLost()) return;
        if (speed > QUICK && !LIVE_ASKED) { giveUp(`too slow: ${speed.toFixed(1)} ms`); made.free(); return; }
        head = made;
        await sleep(1500); // (he takes over first)
        for (const light of ['red', 'light']) { await calm(); if (head !== made) return; await made.bring(light, calm); }
      } catch (e) { failed = String(e?.message || e); console.warn('The head stays a film:', e); }
    },
    /** The graphics context is lost: the film, until it is back and he has been made again. (Safari takes it from pages in the background.) */
    lost() { again = asked && !failed; asked = false; head?.leave(); head = null; share = 0; },
    back(gl, meta) { if (again) { again = false; this.load(gl, meta); } },
    /** The time since the frame before (ms), where it was asked for right after it; else 0. */
    frame(ms) {
      if (!ms) return;
      if (share < 1 || leaving || ms > 250) { count = late = 0; return; }
      count++; if (ms > WATCH.gap) late++;
      if (count < WATCH.frames) return;
      strikes = late > WATCH.late ? strikes + 1 : 0;
      count = late = 0;
      if (strikes >= WATCH.strikes && FULL && !tired) { tired = true; strikes = 0; } // (for good: not tried again in this visit)
      else if (strikes >= WATCH.strikes && !LIVE_ASKED) giveUp('too many late frames');
    },
    /**
     * A step on. lights: those that show; may: the page allows it; rested: ms it has stood still; film: the film's time (s); at: how far he looks
     * further than in the film (degrees), lead: how far he still has to go there, steady: how much of the film's look aside is taken out of that
     * again. Returns what of him to show: { share, dark, red, light, depth }.
     */
    step(dt, { lights, may: here, rested, film, at, lead, steady, blink }) {
      still = rested;
      if (!head) return { share: 0 };
      if (here && !leaving && lights.every((l) => head.has.has(l))) {
        // (He begins where the film looks straight at us, and he with it.)
        if (share > 0 || (aside(film) < 0.01 && Math.abs(LOOP(film).gaze[0]) < 0.02 && Math.hypot(...at) < 4)) share = Math.min(1, share + dt / COMES);
      } else share = Math.max(0, share - dt / GOES);
      if (leaving && !share) { head.free(); head = null; return { share: 0 }; }
      const on = lights.filter((l) => head.has.has(l));
      if (share <= 0 || !on.length) return { share: 0 };
      const from = performance.now(), drawn = head.draw(film, at, lead, dt, blink, steady, on);
      draws++; drew = true;
      took += (performance.now() - from - took) * 0.1;
      return { share, ...drawn };
    },
  };
}

/** What a phone makes of it, on the screen: frames a second, the late ones, and what shows. */
export function liveReadout(live, state) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:8px;top:max(8px,env(safe-area-inset-top));z-index:99;padding:6px 8px;border-radius:6px;background:rgb(0 0 0/.6);color:#fff;font:11px/1.45 ui-monospace,monospace;white-space:pre;pointer-events:none';
  document.body.append(el);
  const began = performance.now();
  let frames = 0, late = 0, worst = 0, last = 0, since = began, drawn = 0, usual = 1000 / 60;
  (function tick(now) {
    if (last) { const gap = now - last; frames++; if (gap > usual * 1.5) late++; if (gap > worst) worst = gap; }
    last = now;
    if (now - since > 1000) {
      const s = live.status, total = Math.round((now - began) / 1000);
      el.textContent = `page ${Math.round(frames * 1000 / (now - since))} fps  ${late} late  worst ${Math.round(worst)} ms\n${s.failed ? 'failed: ' + s.failed : !s.ready ? 'the real head is on its way' : s.share > 0 ? `REAL HEAD  ${Math.round((live.draws - drawn) * 1000 / (now - since))} fps  (${live.rate})\n${s.size.join('x')}  gpu ${s.speed}  cpu ${s.took} ms\n${s.lights.join(' + ')}` : 'film'}\n${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}  ${state()}`;
      frames = late = worst = 0; since = now; drawn = live.draws;
    }
    requestAnimationFrame(tick);
  })(began);
}
