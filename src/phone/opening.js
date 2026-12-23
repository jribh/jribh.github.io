// The opening: the head's film, played by the thumb. The stage holds still (position: sticky) while the page scrolls 2.3
// screens past it, and one number, where the scroll is in it, drives all of it: the film's frame, the sun that comes up
// behind the head, the words, and at the end the fluted glass that closes over it.
//
// Nothing here renders 3D. A frame of it costs one or two pictures drawn on a canvas, a circle, and a few opacities and
// transforms; when the page is still, nothing runs.
import wakeUrl from '../assets/phone/wake.film';
import blinkUrl from '../assets/phone/blink.film';
import asideUrl from '../assets/phone/aside.film';
import turnUrl from '../assets/phone/turn.film';
import { Reel, drawPicture } from './film.js';
import { sunAt } from './path.js';
import { clamp01, smooth, follow, setStyle } from './motion.js';

const FILM_END = 0.93;      // where in the scroll the film ends; the rest is the glass closing
const WAKE = 1500;          // ms: the eyes open, and the glass draws off
const PROFILE = 0.3;        // where in the film the head is in profile, before the sun
const REACH = 0.62;         // of the screen's width: a thumb's way from the front to the side
const BLINK_EVERY = [4500, 9000];

export function opening(root, { reduced }) {
  const $ = (s) => root.querySelector(s);
  const stage = $('.ph-open__stage'), head = $('.ph-open__head'), film = $('.ph-open__film'), sky = $('.ph-open__sky');
  const ctx = film.getContext('2d'), skyAir = sky.getContext('2d', { alpha: false });
  const words = $('.ph-open__words'), eye = $('.ph-open__eye'), beyond = $('.ph-open__beyond'), tagline = $('.ph-open__tagline');
  const intro = $('.ph-open__intro'), logo = $('.ph-open__logo'), turnWords = $('.ph-open__turn'), trade = $('.ph-open__trade');
  const embers = $('.ph-open__embers'), floor = $('.ph-open__floor');
  const turn = new Reel(turnUrl), wake = new Reel(wakeUrl), blink = new Reel(blinkUrl), aside = new Reel(asideUrl);

  let W = 0, H = 0, headH = 0, headX = 0, headFoot = 0, dpr = 1;
  function measure() {
    W = stage.clientWidth; H = stage.clientHeight; headH = head.clientHeight;
    const box = head.getBoundingClientRect(), about = stage.getBoundingClientRect();
    headX = box.left - about.left + box.width / 2; headFoot = about.bottom - box.bottom; // (to one side, and lower, in landscape)
    dpr = Math.min(1.5, window.devicePixelRatio || 1); // (a soft gradient and a disc)
    sky.width = Math.round(W * dpr); sky.height = Math.round(H * dpr);
    drawnSky = '';
  }

  // ---- the sun
  let drawnSky = '';
  /**
   * Draws the sun once out of sight, while the opening still holds still: the first time a kind of paint is used the browser
   * builds a GPU program for it, which held the first swipe still for a sixth of a second.
   */
  function warmSky() {
    const c = document.createElement('canvas'); c.width = sky.width; c.height = sky.height;
    drawnSky = ''; drawSky(0.45, c.getContext('2d', { alpha: false })); drawnSky = '';
    return createImageBitmap(c).then((pic) => pic.close(), () => {});
  }
  function drawSky(t, air = skyAir) {
    const { r, y, gone } = sunAt(t);
    const key = r <= 0 ? 'night' : r > 1.2 && gone <= 0 ? 'day' : `${r.toFixed(4)} ${y.toFixed(4)}`;
    if (key === drawnSky) return;
    drawnSky = key;
    const w = sky.width, h = sky.height, k = headH * dpr;
    const room = air.createLinearGradient(0, 0, 0, h);
    room.addColorStop(0, '#080818'); room.addColorStop(0.5, '#0B0711'); room.addColorStop(1, '#060607');
    air.fillStyle = room; air.fillRect(0, 0, w, h);
    const glow = air.createRadialGradient(w / 2, h * 0.8, 0, w / 2, h * 0.8, w * 1.05);
    glow.addColorStop(0, 'rgba(126,20,14,0.62)'); glow.addColorStop(0.5, 'rgba(70,12,16,0.30)'); glow.addColorStop(1, 'rgba(20,6,14,0)');
    air.fillStyle = glow; air.fillRect(0, 0, w, h);
    if (r <= 0) return;
    const cx = headX * dpr, cy = h - headFoot * dpr - y * k;
    const R = r * k * (r > 0.34 ? 1 + 1.6 * smooth(0.34, 1.25, r) * Math.max(0, w / k - 1) : 1); // (a wide screen takes a wider sun)
    const corona = air.createRadialGradient(cx, cy, R, cx, cy, R + 0.22 * k);
    corona.addColorStop(0, 'rgba(255,72,30,0.55)'); corona.addColorStop(0.35, 'rgba(255,60,24,0.18)'); corona.addColorStop(1, 'rgba(255,50,20,0)');
    air.fillStyle = corona; air.fillRect(0, 0, w, h);
    const disc = air.createRadialGradient(cx, h - 0.62 * k, 0, cx, h - 0.62 * k, 1.15 * k);
    disc.addColorStop(0, '#FF4A26'); disc.addColorStop(0.55, '#F2321C'); disc.addColorStop(1, '#D91A14');
    air.fillStyle = disc; air.beginPath(); air.arc(cx, cy, R, 0, Math.PI * 2); air.fill();
  }

  // ---- the head
  let woken = reduced ? 1 : 0, wokenAt = 0, blinkAt = Infinity, drawnHead = '';
  function drawHead(p, now) {
    const t = clamp01(p / FILM_END), at = t * Math.max(0, turn.count - 1);
    let pic = null, name = '';
    if (woken < 1 && p < 0.02 && wake.count) {
      const i = Math.round(woken * (wake.count - 1));
      pic = wake.seek(i); name = 'w' + i;
    } else if (now >= blinkAt && p < 0.02 && blink.count) {
      const b = [0, 1, 2, 2, 1, 0][Math.floor((now - blinkAt) / 42)];
      if (b === undefined) nextBlink(now); else { pic = blink.seek(b); name = 'b' + b; }
    }
    if (!pic && Math.abs(hand.x) > 0.004) {
      // Turned by hand: from where the scroll has it, on into the turn one way, or the other way from the front.
      if (hand.x > 0 && turn.count) { const i = Math.round(at + hand.x * (PROFILE * turn.count - at)); pic = turn.seek(i); name = 't' + i; }
      else if (hand.x < 0 && p < 0.06 && aside.count) { const i = Math.round(-hand.x * (aside.count - 1)); pic = aside.seek(i); name = 'a' + i; }
    }
    if (!pic && turn.count) { const i = Math.round(at); pic = turn.seek(i); name = 't' + i; }
    if (!pic && wake.count) { pic = wake.seek(wake.count - 1); name = 'w'; }
    if (!pic) return;
    // The fluted glass: drawn off as the head wakes, and closing from the left at the end.
    const close = smooth(0.86, 1, p), open = 1 - smooth(0.1, 1, woken);
    const glass = close > 0 ? (x) => smooth(0, 1, clamp01(close * 2.1 - x * 1.1)) : open > 0 ? (x) => open * smooth(0, 1, clamp01(open * 2 - (1 - x))) : null;
    const key = `${name} ${pic.width} ${close.toFixed(3)} ${open.toFixed(3)} ${turn.pictures.has(Math.round(at))}`;
    if (key === drawnHead) return;
    drawnHead = key;
    drawPicture(ctx, pic, glass);
    head.classList.add('is-playing');
  }
  const nextBlink = (now) => { blinkAt = now + BLINK_EVERY[0] + Math.random() * (BLINK_EVERY[1] - BLINK_EVERY[0]); clearTimeout(nextBlink.t); nextBlink.t = setTimeout(() => scroll.poke(), blinkAt - now + 5); };

  // ---- the thumb: sideways over the head turns it, and it swings back when let go. Up and down stays the page's own scroll.
  const hand = { x: 0, v: 0, to: 0, held: false, from: 0 };
  stage.addEventListener('pointerdown', (e) => { if (scroll.at < 0.16 && woken >= 1 && !e.target.closest('a')) { hand.held = true; hand.from = e.clientX - hand.x * W * REACH; } });
  stage.addEventListener('pointermove', (e) => {
    if (!hand.held) return;
    const x = (e.clientX - hand.from) / (W * REACH);
    hand.to = Math.max(-1, Math.min(1, x)); scroll.poke();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) stage.addEventListener(type, () => { if (hand.held) { hand.held = false; hand.to = 0; scroll.poke(); } });
  let handAt = 0;
  function stepHand(now) {
    const dt = Math.min(0.032, (now - handAt) / 1000 || 0.016); handAt = now;
    if (hand.x === hand.to && !hand.v) return false;
    const w = hand.held ? 26 : 9, z = hand.held ? 1 : 0.62; // closely under the thumb; loosely, with a small overswing, after
    hand.v += (w * w * (hand.to - hand.x) - 2 * z * w * hand.v) * dt;
    hand.x += hand.v * dt;
    if (Math.abs(hand.to - hand.x) < 0.002 && Math.abs(hand.v) < 0.02) { hand.x = hand.to; hand.v = 0; }
    return hand.x !== hand.to || hand.v !== 0;
  }

  // ---- the words
  const show = (el, o, y = 0) => { setStyle(el, 'opacity', o.toFixed(3)); setStyle(el, 'transform', `translate3d(0, ${y.toFixed(1)}px, 0)`); };
  function setWords(p) {
    const out = smooth(0.03, 0.13, p);
    show(intro, 1 - out, -40 * out); show(logo, 1 - out, -24 * out);
    const inn = smooth(0.40, 0.56, p), away = smooth(0.70, 0.80, p);
    show(words, smooth(0.38, 0.46, p) * (1 - away), -60 * away);
    setStyle(eye, 'transform', `translate3d(0, ${((1 - smooth(0.38, 0.52, p)) * 40).toFixed(1)}px, 0)`);
    setStyle(beyond, 'transform', `translate3d(0, ${((1 - inn) * headH * 0.42).toFixed(1)}px, 0)`);
    show(tagline, smooth(0.52, 0.60, p) * (1 - smooth(0.68, 0.74, p)), 24 * (1 - smooth(0.52, 0.60, p)));
    const e = smooth(0.80, 0.89, p);
    show(turnWords, e, 48 * (1 - e));
    show(trade, smooth(0.85, 0.94, p), 0);
    setStyle(embers, 'opacity', String(1 - smooth(0.1, 0.3, p)));
    setStyle(floor, 'opacity', '1');
  }

  function draw(p, now) {
    if (woken < 1 && wokenAt) woken = clamp01((now - wokenAt) / WAKE);
    const turning = stepHand(now);
    drawSky(clamp01(p / FILM_END));
    drawHead(p, now);
    setWords(p);
    return turning || (woken < 1 && wokenAt > 0) || (now >= blinkAt && p < 0.02); // still moving by itself
  }

  measure();
  const scroll = follow(root, { draw, resize: measure, still: reduced });
  for (const r of [turn, wake, blink, aside]) r.onframe = () => scroll.poke();
  if (reduced) { turn.load(); return scroll; }
  warmSky();
  wake.load().then(() => { wokenAt = performance.now() + 150; scroll.poke(); nextBlink(performance.now() + WAKE); });
  turn.load().then(() => blink.load()).then(() => aside.load());
  return scroll;
}
