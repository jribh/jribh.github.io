// Phones that can: when the real head (liveHead.js) stands in for its film (scene.js): while the page rests in the dark light. It is fetched, with the 3D
// library, only where it is wanted; until then, while the page scrolls, and in every other light the film shows, as it always did.
//
// For now only at an address with ?head=live (or live1.25: its picture's size, in the film's), with a readout, to be tried on phones first. ?head=live&stay keeps it while the page scrolls too.
import { LOOP, aside } from './loop.mjs';

const ask = new URLSearchParams(window.location.search), given = /^live([\d.]*)$/.exec(ask.get('head') || '');
export const LIVE_ASKED = !!given;
const SCALE = Math.max(0.5, Math.min(2, +given?.[1] || 1)), STAYS = ask.has('stay');

const RESTS = 350;             // ms the page has rested before it takes over
const COMES = 0.3, GOES = 0.2; // s: the two fade into each other. They show the same moment in the same pose: nothing should be seen of it.
const TURNS_BACK = 0.45;       // s he has to face front again once the page moves, before the film takes over

export function createLive() {
  let head = null, asked = false, share = 0, ready = false, failed = '', over = 0, took = 0, drawn = null;
  return {
    /** How much of it shows, 0..1. */
    get share() { return share; },
    /** Whether he may turn as far as the real head can. */
    get whole() { return share >= 1 && over === 0; },
    get status() { return { ready, failed, share: +share.toFixed(2), took: +took.toFixed(1), size: head?.size }; },
    /** Fetches it and has it ready, out of sight. */
    load(gl, meta) {
      if (asked) return;
      asked = true;
      import('./liveHead.js').then((m) => m.createLiveHead({ gl, meta, scale: SCALE })).then((h) => { head = h; ready = true; }, (e) => { failed = String(e?.message || e); console.warn('The head stays a film:', e); });
    },
    get head() { return head; },
    /** After a lost graphics context: the film again. (It isn't built twice.) */
    lost() { head = null; ready = false; share = 0; },
    /**
     * A step on. may: the light and the page allow it; still: ms the page has rested; film: the film's time (s); at: how far he looks further than
     * in the film (degrees), lead: how far he still has to go there, steady: how much of the
     * film's look aside is taken out of that again. Returns what of it to show: { share, picture, depth }.
     */
    step(dt, { may, still, film, at, lead, steady, blink }) {
      if (!head) return { share: 0 };
      const wants = may && (STAYS || still > RESTS);
      if (wants) {
        over = 0;
        // (It begins where the film looks straight at us, and he with it.)
        if (share > 0 || (aside(film) < 0.01 && Math.abs(LOOP(film).gaze[0]) < 0.02 && Math.hypot(...at) < 4)) share = Math.min(1, share + dt / COMES);
      } else if (share > 0) {
        over += dt;
        if (!may || over > TURNS_BACK || Math.hypot(...at) < 0.7) share = Math.max(0, share - dt / GOES);
      }
      if (share <= 0) { over = 0; return { share: 0 }; }
      const from = performance.now();
      drawn = head.draw(film, at, lead, dt, blink, steady);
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
  let frames = 0, late = 0, worst = 0, last = 0, since = began, usual = 1000 / 60;
  (function tick(now) {
    if (last) { const gap = now - last; frames++; if (gap > usual * 1.5) late++; if (gap > worst) worst = gap; }
    last = now;
    if (now - since > 1000) {
      const s = live.status, total = Math.round((now - began) / 1000);
      el.textContent = `${Math.round(frames * 1000 / (now - since))} fps  ${late} late  worst ${Math.round(worst)} ms\n${s.failed ? 'failed: ' + s.failed : !s.ready ? 'the real head is on its way' : s.share > 0 ? `REAL HEAD  ${s.size.join('x')}  cpu ${s.took} ms` : 'film'}\n${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}  ${state()}`;
      frames = late = worst = 0; since = now;
    }
    requestAnimationFrame(tick);
  })(began);
}
