// The home page's scene on phones and tablets: footage of the real head (tools/phone/film.mjs) in place of the 3D one, in the same rooms,
// behind the same glass, timed by the same scroll (scrollScore.js, dawn.js, sceneTheme.js). No 3D library: three small WebGL
// passes over one video (shaders.js), drawn only when the video or the page has moved.
//
//   1. compose   the room and the head in its light(s); the head's depth in the alpha
//   2. blur      four steps of blur, each twice the last (the glass's frost, the bottom blur, the scene behind copy)
//   3. finish    the glass (effects/glassGLSL.js: desktop's own), the words behind the head, Work's veil, the grain;
//                then the sparks
//
// The head faces the visitor throughout (but at Contact on an iPad on its side: TURN); only its look wanders a few degrees, in the footage. All that lay over the live scene
// on phones as layers of the page (the scrim, the veil, the words) is drawn in here: each such layer had Safari blend, and
// often blur, the whole screen once more.
//
// The canvas is a little taller than the screen, so the bars of Safari sliding away uncover more of it, and it is stuck to the
// screen by CSS (position: sticky) until LET'S TALK is in place. From there it leaves with the page, by itself.
import { reededParams as GLASS, computeFluteWidthPx, pebbleRows, grainStrength, HELD } from '../effects/glassGLSL.js';
import { smooth, clamp01, pageLayout, progressForScroll, frostForScroll, fluteScaleForScroll, getGlassModeForProgress, afterWorkTimeline, newSun, sunForScroll, contactShift, contactShiftUnits } from '../scrollScore.js';
import { DAWN, dawnFront, dawnCover } from '../dawn.js';
import { createSceneTheme } from '../sceneTheme.js';
import { stepSceneCalm } from '../sceneCalm.js';
import { veilEdges, veilDarkAt, onVeilUpdate } from '../backgroundVeil.js';
import { COVER, WHOLE_GLASS } from '../layout.js';
import { program, texture, upload, target } from './gl.js';
import { COMPOSE, DOWN, BLUR, RELIEF, FINISH, FOOT, IVORY, HEAD_LAG } from './shaders.js';
import { createSparks } from './sparks.js';
import { UNDER_BARS } from './edges.js';
import { barTakes } from '../barColour.js';
import { readable } from '../readPicture.js';
import { sectionWords, talkWords } from './words.js';
import { follow, moltenPlace, moltenProgress, wordsZoom } from '../moltenWords.js';
import { DecodedFilm, canDecode } from './decoded.js';

const NECK = [0.75, 12]; // what the head turns about when it looks aside (tilt.js): the scene's units, to the right and up
const SPARKS = [1, 0.7, 0.35, 0, 1, 0]; // main.js EMBERS_BY_SECTION (none in Contact's light)
const PANE = [195.5, 204.5]; // the depths the glass stands between: wider than the live scene's (glassGLSL.js depthD0, depthD1), as the footage's depth is coarser
// Section 2's words soften as they leave over the top: from so far down the screen (px; with fades along the edges, and without).
const LEAVES = { faded: [40, 130], clear: [8, 36] };
// LET'S TALK comes in above the head, on its own, as the page's other headings do: once the page is this close to where it is in place
// (from: screens; gone again a little further back, off), in so many seconds, rising (screens) out of a blur (px). Tied to the scroll,
// as it was, it crept along at a fifth of the finger's speed, stood, then left with the page, in a phone's uneven steps: it read as lag.
const TALK = { from: 0.28, off: 0.4, takes: 0.7, leaves: 0.35, rise: 0.05, blur: 9 };
const STILL_FOR = 0.8;  // s the page has rested before a blink is allowed
// The light at Contact follows the scroll this closely (s), and never further behind than this (screens). Its edge goes 2.3
// times as fast as the page (dawn.js), so the uneven steps in which a phone reports a scroll showed as jerks. At most this
// far behind, it still has the whole screen by the time the canvas lets go of it.
const DAWN_EASE = 0.08, DAWN_BEHIND = 0.5;
// So does everything else in the scene (section 2's sun and words, the glass, the framing), a little closer.
const EASE = 0.06, BEHIND = 0.3;
// ms the opening waits for the films, once the pictures are in: for all of the one of the head coming up, and for so much of the loop that
// it goes on from there without a stop. A moment more of the loading screen is better than a head that comes up and freezes, or stands
// still and then starts to move (the user's wish, 2027-01-01). Lines that need no wait get none; where the first film alone would take longer
// (under about 1.2 Mbit/s), it gets RISE_WAIT only, then the head is level and still until the loop is there.
const FILMS_WAIT = 5000, RISE_WAIT = 1500;
const RUNWAY = 2;       // s from the opening until the loop is needed: the dark (intro.js) and the head coming up
const LOOP_FIRST = 0.42, LOOP_STARTS = 1; // of the loop's bytes: what it takes to be going there (from the whole picture before it, and some ahead); s on top, to open it and get to its place
const SHARED = 1.4;     // the line is about this much quicker than the pictures say, which come beside the scripts
const SLOW_LINE = 8;    // Mbit/s: below, the loop is fetched as soon as the line is free, and has it to itself until it is in
const ALONE_WITHIN = 12e3; // ms it may have the line for
const LOOK_AFTER = 500, STOPPED = 2500, RISE_WITHIN = 6000; // ms: how often the films are looked after; no new picture for so long means one is stuck; the opening's film may take this long in all
const LEISURE = 3;      // ms at a time, for work done while the logo draws itself
const A_PICTURE = 7e4;  // bytes: one's size until its server has said
// A device that can't hold SLOW ms a frame while scrolling takes the next of its densities (pixels per CSS pixel, kit.js).
const SLOW = 21, RESIZE_AFTER = 500; // (ms at rest before it changes)
// While the page rests it is drawn at the screen's own sharpness, where the kit says so (rest): only the film moves then, at 30 frames
// a second, so that costs no more than a scroll at less. It goes back as a finger comes down, before the scroll has begun.
const REST_AFTER = 350, SHARP_AFTER = 900; // (ms: the canvas; the finer film, which takes a moment's work to set down)
const TURN_LATE = 1.1; // s: the turn on its own, for who was at Contact before its film was ready
const TURN = 18;        // degrees: how far the head turns at Contact, beside the form (kit.turn), as desktop's does (main.js updateSection6Effects)
const FINE_FROM = 5;    // Mbit/s: the finer films (kit.fine) and the turn from here on. (As lineSpeed reads it, about 0.7 of the line: 7 in truth.)
const FINE_WITHIN = 12e3; // ms a finer film may take to be here, all of it: longer, and the line was judged wrong
const LINE_KEY = 'line-mbit', LINE_DAYS = 30; // what the line gave when it was last really used

// Between dark and light, as the room goes there (COMPOSE in shaders.js): by way of ember and peach. (0..255; t: how far.)
const toLab = (c) => {
  const [r, g, b] = c.map((v) => (v / 255) ** 2.2);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
};
const fromLab = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s]
    .map((v) => 255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
};
function sunrise(dark, light, t) {
  const from = toLab(dark), to = toLab(light), ember = 4 * t * (1 - t);
  return fromLab(from.map((v, i) => v + (to[i] - v) * t + ember * [0.015, 0.115 - 0.085 * t, 0.060 + 0.010 * t][i]));
}

const picture = (url) => new Promise((done, fail) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => done(i)); i.onerror = () => fail(new Error('no ' + url)); i.src = url; });
/** The same, telling how many of its bytes are in (told(so far, all of them or 0)): the loading bar goes by them. */
const pictureTold = (url, told) => new Promise((done, fail) => {
  const x = new XMLHttpRequest();
  x.open('GET', url);
  x.responseType = 'blob';
  x.onprogress = (e) => told(e.loaded, e.lengthComputable ? e.total : 0);
  x.onload = () => { if (x.status >= 400 || !x.response) { fail(); return; } told(x.response.size, x.response.size); const u = URL.createObjectURL(x.response); picture(u).finally(() => URL.revokeObjectURL(u)).then(done, fail); };
  x.onerror = fail;
  x.send();
}).catch(() => picture(url));
/** Does a generator's work in the time frames leave over: LEISURE ms of it at a time, all the rest at once when `hurry` says so. */
async function atLeisure(work, hurry) {
  for (;;) {
    const from = performance.now();
    do { const { done, value } = work.next(); if (done) return value; } while (hurry() || performance.now() - from < LEISURE);
    await new Promise((r) => setTimeout(r, 12));
  }
}
const probe = (height) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;top:0;width:0;height:${height};visibility:hidden`; document.body.append(d); const h = d.offsetHeight; d.remove(); return h; };

/** kit: the device's footage and how it frames it (kit.js, tablet/kit.js). drawn: the logo is, until: the loading screen may go.
 *  told(part, share): how far the files are in (loadProgress.js). looks: where the head looks (phones: tilt.js). live: the real head, for phones that can (live.js). */
export function createScene({ canvas, kit, reduced = false, drawn = Promise.resolve(), until = Promise.resolve(), told = () => {}, looks = null, live = null }) {
  const META = kit.meta;
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const track = canvas.parentElement;
  const theme = createSceneTheme({ reducedMotion: reduced });
  const sun = newSun();

  // ---- what is drawn with
  let parts = null, sparks = null, tex = null, composed = null, sizes = null, smaller = null, steps = null, half = null, relief = null, flatFor = true, lost = false, pebble = null;
  const pictures = {};
  function ask() {
    const has = (text, ...names) => text.replace('\n', `\n${names.map((n) => `#define ${n}\n`).join('')}`), look = looks ? ['LOOKS'] : [];
    parts = { compose: program(gl, has(COMPOSE, ...(TURNS ? ['TURNS'] : []), ...look)), down: program(gl, DOWN), blur: program(gl, BLUR), finish: program(gl, has(FINISH, ...look)) };
    if (looks) parts.relief = program(gl, RELIEF);
    sparks = createSparks(gl);
  }
  function build() {
    for (const k in parts) parts[k] = parts[k]();
    sparks.build();
    gl.bindVertexArray(null);
    tex = { film: texture(gl), turn: texture(gl), turnLids: texture(gl), fine: texture(gl), fineLids: texture(gl), lids: texture(gl), unlit: texture(gl), rooms: texture(gl), words: texture(gl, { min: gl.LINEAR_MIPMAP_LINEAR }), field: texture(gl), talk: texture(gl, { min: gl.LINEAR_MIPMAP_LINEAR }), pebble: texture(gl, { wrap: gl.REPEAT }) };
    sizes = [target(gl), target(gl)]; // (the head's picture in motion and at rest: each keeps its size)
    composed = sizes[0];
    smaller = target(gl);
    sharp.lidsIn = turn.drawn = false;
    if (turn.v) drawTurn();
    steps = [0, 1, 2, 3].map(() => target(gl));
    half = [0, 1, 2, 3].map(() => target(gl));
    relief = looks && [target(gl), target(gl)];
    flatFor = true; blank = null;
    const { data, size } = pebble;
    gl.bindTexture(gl.TEXTURE_2D, tex.pebble);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (pictures.rooms) { upload(gl, tex.rooms, roomsNow()); upload(gl, tex.lids, pictures.lids); upload(gl, tex.unlit, pictures.unlit); showStill(); }
    if (open && !video.paused) { dull(); playing = fresh = true; } // (after a lost context: the film never stopped, and without this the head stayed away)
    words = talk = null;
  }

  // ---- the screen
  // (h: its picture's height in the page's area; up, down: how far it runs on under Safari's bars; all: the canvas's.)
  const S = { w: 0, h: 0, up: 0, down: 0, all: 0, vh: 0, big: 0, upright: true, dpr: 0, stuckTo: Infinity };
  let density = 0;
  const moves = () => kit.moves(S.upright), stage = () => kit.stage(S.upright), view = () => kit.view(S.upright);
  const frameOf = () => (moves() ? META.frame : META.wide);
  const roomsNow = () => pictures[S.upright ? 'rooms' : 'roomsWide'] || pictures.rooms;
  const tall = (f) => f[2] * META.h / META.w;
  function measure(force) {
    const w = document.documentElement.clientWidth, upright = window.innerHeight >= window.innerWidth;
    if (!force && w === S.w && upright === S.upright) return false;
    const turned = upright !== S.upright;
    S.w = w; S.upright = upright;
    S.vh = probe('100svh') || window.innerHeight; S.big = Math.max(probe('100lvh'), S.vh);
    S.h = Math.ceil(Math.max(view().tall * S.vh, S.big));
    Object.assign(S, kit.overhang ? kit.overhang(upright, S.h) : { up: 0, down: 0 });
    S.all = S.up + S.h + S.down;
    canvas.style.height = `${S.all}px`;
    canvas.style.top = track.style.top = `${-S.up}px`;
    document.documentElement.style.setProperty('--scene-h', `${S.h}px`);
    if (turned && pictures.rooms) { upload(gl, tex.rooms, roomsNow()); readRooms(roomsNow()).catch(() => {}); if (!kit.moves(!upright) || !moves()) showStill(); }
    words = talk = null; wordsAt = -1e9;
    resize();
    return true;
  }
  let resting = false, touching = false;
  function resize() {
    const at = (d) => Math.min(window.devicePixelRatio || 1, d), size = (d) => [Math.round(S.w * d), Math.round(S.all * d)];
    S.dpr = at(resting ? kit.rest : kit.densities[density]);
    [S.pw, S.ph] = size(S.dpr); // what is drawn...
    const [w, h] = size(at(kit.rest || kit.densities[density])); // ... and the canvas: with kit.rest it keeps its size, as a new one takes
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } // two frames. A smaller picture is stretched over it.
  }
  // Where the canvas lets go of the screen: with LET'S TALK in place (#contact's top at the top of the screen); or at the page's end.
  let trackH = 0;
  // (The heading's box here is the head's whole stage, the heading some way down it.)
  const talkTop = (L) => L.talkTop + (talk ? talk.inset : stage() ? 0.2 * S.vh : 0);
  function layTrack(L) {
    const last = L.pageTop[L.n - 1] || 0, end = stage() ? last : Math.max(0, last + (L.height[L.n - 1] || 0) - S.h);
    S.stuckTo = end;
    if (Math.abs(end + S.all - trackH) > 0.5) { trackH = end + S.all; track.style.height = `${trackH}px`; }
  }

  // ---- the footage
  const reel = () => {
    const v = document.createElement('video');
    Object.assign(v, { muted: true, playsInline: true, preload: 'auto', disableRemotePlayback: true });
    v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.className = 'phone-film';
    return v;
  };
  let usual = reel();
  usual.loop = true;
  // Where a video may not start by itself (Safari in Low Power Mode, or told never to), the films are decoded here instead (decoded.js), from
  // the first refusal on. Where that can't be either, the still picture stays until a tap.
  let decodes = false, barred = false;
  const refused = (e) => e?.name === 'NotAllowedError' && !decodes && canDecode();
  let video = usual; // (the one that plays: at Contact on its side, turn.v)
  const hevc = video.canPlayType('video/mp4; codecs="hvc1.1.6.L150.B0"');
  let shownAt = 0; // (the film's time as it was last handed to the graphics chip)
  let playing = false, wanted = false, fresh = false, seen = -1, wrapped = false, blink = -1;
  let first = 0; // (Mbit/s, by the first pictures)
  function load(mbit = first) {
    first = mbit;
    const [film, film264] = kit.film;
    loopFrom = performance.now();
    if (decodes) { usual.remove(); usual = video = decoded([film264, film]); judge(); usual.load(); return; }
    judge();
    video.src = hevc ? film : film264;
    if (hevc) video.addEventListener('error', () => { video.src = film264; if (wanted) play(); }, { once: true });
    document.body.append(video);
  }
  function onFrame(_, meta) {
    const t = meta ? meta.mediaTime : video.currentTime;
    if (!sharp.on) frameIn(t);
    if (!video.paused) nextFrame();
  }
  /** Once the loop is in: whether the line is quick enough for the finer films and the turn. */
  function judge() { if (kit.fine && hevc && !reduced) video.addEventListener('canplaythrough', () => maySharpen(first), { once: true }); }
  /** A film that goes round, decoded here. */
  function decoded(urls) {
    const v = new DecodedFilm(urls);
    v.loop = true;
    v.addEventListener('error', () => cantDecode(v));
    return v;
  }
  /** The films from here on without the browser's video. */
  function decodeAll() {
    decodes = true;
    dropSharp();
    const at = video.currentTime, turned = video !== usual, old = usual;
    load();
    old.remove(); old.removeAttribute('src'); old.load();
    if (turn.v) { const v = decoded([turn.v.src]); turn.v.remove(); turn.v = v; v.load(); }
    video = turned ? turn.v : usual;
    video.currentTime = at;
  }
  /** It can't be decoded either: back to the browser's, which a tap starts. */
  function cantDecode(v) {
    if (v !== usual) { if (turn.v === v) turn.v = null; if (video === v) { video = usual; play(); } v.remove(); return; }
    barred = true; decodes = false; playing = false;
    v.remove();
    const own = video === v;
    usual = reel(); usual.loop = true;
    if (own) video = usual;
    usual.src = hevc ? kit.film[0] : kit.film[1];
    document.body.append(usual);
  }
  const frameIn = (t) => { lastFrame = performance.now(); if (t !== seen) { if (t < seen - 1) wrapped = true; seen = t; fresh = true; kick(); } };
  const asked = new Set();
  const nextFrame = () => {
    const v = video;
    if (asked.has(v)) return;
    asked.add(v);
    const go = (a, b) => { asked.delete(v); if (v === video) onFrame(a, b); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(go); else requestAnimationFrame(() => go());
  };
  function play() {
    wanted = true;
    if (reduced || !moves() || !video.paused) return;
    const v = video;
    lastFrame = performance.now();
    v.play().then(() => { if (v === video) { playing = true; nextFrame(); } }, (e) => {
      if (v !== video) return;
      if (refused(e)) { decodeAll(); if (wanted) play(); } else if (e?.name === 'NotAllowedError') barred = true; else if (decodes && e?.name === 'NotSupportedError') cantDecode(v);
    }); // (paused meanwhile: lookAfter starts it again if it is still wanted)
  }
  /** Starts a film again that stopped without being told to: the system pauses them for a call, for another app's sound, or on its own, and says nothing. */
  let lastFrame = 0, stuck = 0;
  function lookAfter() {
    if (!open || away || document.hidden || lost || reduced) return;
    const since = performance.now() - lastFrame;
    if (rise?.running && !rise.over) { if (performance.now() - rise.at > STOPPED || performance.now() - rise.from > RISE_WITHIN) { endRise(); play(); } return; }
    if (!wanted || barred || !moves()) return;
    if (sharp.on && (sharp.v.paused || since > STOPPED)) dull();
    if (sharp.on) return;
    if (video.paused) play();
    else if (since < STOPPED) stuck = 0;
    else if (video.readyState >= 3 && !video.seeking) { // (else it is still on its way)
      if (++stuck > 2 && !decodes && canDecode()) { stuck = 0; decodeAll(); } else { video.pause(); asked.delete(video); }
      play();
    }
  }
  /** Has a film ready to go at once: plays it up to its first frame and holds it there. Fails where it may not play by itself (Low Power Mode). */
  async function prime(v) {
    await v.play();
    await new Promise((there) => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(there); else there(); });
    v.pause();
  }

  // ---- the finer films (kit.fine: tablets), while the page rests, which is when the head is looked at: one for each light, as only one
  // shows then, so each has fewer pixels than the usual film with its three. In motion that one shows; it plays on underneath, in step,
  // so it is there at once as a finger comes down. (All three lights in one film this fine lost an M1 iPad Pro 16% of the next
  // scroll's frames.) Each is fetched when its light is first rested in.
  const sharp = { films: [], all: [], line: null, proven: false, v: null, light: -1, on: false, turn: 0, busy: false, lids: null, from: null, may: false };
  const LEAD = 0.45, LATE = 0.05; // s: how far ahead it is set down, to be ready there in time; how long it takes to start
  const between = (a, b) => { const n = META.seconds, d = ((a - b) % n + n) % n; return d > n / 2 ? d - n : d; }; // (round the loop)
  // How quick the line is, in Mbit/s: by the loop, the largest thing every visit fetches (4 MB), as far as it is in when it can play through. (The first
  // small pictures, by which it went before, mostly measure the way there and back: 8 on a line of 60.) On a visit whose files come from the
  // browser's own store there is nothing to measure: what the line gave last time counts, and an unknown one passes, as the finer films are watched.
  let loopFrom = 0;
  function lineSpeed(pictures) {
    const sent = performance.getEntriesByType('resource').reduce((n, e) => n + (/\.(mp4|webp)$/.test(e.name) ? e.transferSize || 0 : 0), 0);
    if (sent < 3e5) { try { const [v, at] = (localStorage.getItem(LINE_KEY) || '').split('@').map(Number); return at && Date.now() - at < LINE_DAYS * 864e5 ? v : Infinity; } catch { return Infinity; } }
    const b = video.buffered, loop = b.length ? b.end(b.length - 1) / META.seconds * META.bytes * 8 / 1000 / Math.max(1, performance.now() - loopFrom) : 0;
    return keepSpeed(Math.max(pictures, loop));
  }
  function keepSpeed(mbit) { try { localStorage.setItem(LINE_KEY, `${mbit.toFixed(1)}@${Date.now()}`); } catch { /* private mode */ } return mbit; }
  /** A finer film on its way: all of it in time, or it and the others are given up. (The page's pictures may come beside it: half the speed will do.) */
  async function watchFilm(v) {
    for (const from = performance.now(); performance.now() - from < FINE_WITHIN;) {
      await new Promise((r) => setTimeout(r, 400));
      if (v.buffered.length && v.buffered.end(v.buffered.length - 1) > META.seconds - 0.2) {
        const sent = performance.getEntriesByName(v.currentSrc).reduce((n, e) => n + (e.transferSize || 0), 0), mbit = sent * 8 / 1000 / (performance.now() - from);
        if (sent > 3e5 && mbit < FINE_FROM / 2) keepSpeed(mbit); else sharp.proven = true;
        return;
      }
      if (!v.isConnected) return;
    }
    keepSpeed(0);
    dropSharp();
  }
  async function maySharpen(pictures) {
    sharp.line = +lineSpeed(pictures).toFixed(1);
    if (sharp.line < FINE_FROM || navigator.connection?.saveData) return;
    turn.may = true;
    if (decodes || !navigator.mediaCapabilities) return; // (decoded here, the usual film does: Low Power Mode is for saving)
    const can = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: kit.fine.asks }).catch(() => null);
    sharp.may = !!can?.supported && can.powerEfficient && !decodes; // (in hardware. Safari calls no film smooth: keepsUp looks for itself)
    if (sharp.may) picture(kit.fine.lids).then((i) => { sharp.lids = i; }, () => {});
  }
  /** The film of a light, or null while it is on its way. */
  function sharpFilm(light) {
    if (sharp.films[light] === undefined) {
      const v = reel();
      sharp.films[light] = null;
      sharp.all.push(v);
      v.loop = true;
      v.src = kit.fine.films[light];
      document.body.append(v);
      watchFilm(v);
      // (Safari fetches a film's pictures only once it has been played.)
      prime(v).then(() => { sharp.films[light] = v; }, () => { v.remove(); sharp.all = sharp.all.filter((o) => o !== v); });
    }
    return sharp.films[light];
  }
  function dropSharp() { dull(); sharp.may = false; for (const v of sharp.all) { v.removeAttribute('src'); v.load(); v.remove(); } sharp.films = []; sharp.all = []; }
  /** The page rests: sets the finer film down a little ahead of the usual one, waits for that to get there, and takes over. */
  async function sharpen() {
    const v = sharp.v, turn = ++sharp.turn, mine = () => turn === sharp.turn;
    sharp.busy = true; // (until dull)
    try {
      v.currentTime = (video.currentTime + LEAD) % META.seconds;
      await new Promise((there) => v.addEventListener('seeked', there, { once: true }));
      while (mine() && between(v.currentTime, video.currentTime) > LATE) await new Promise(requestAnimationFrame);
      if (!mine()) return;
      await v.play();
      const next = () => v.requestVideoFrameCallback((_, meta) => {
        if (!mine()) return;
        if (!sharp.on) { sharp.on = fresh = true; sharp.from = null; if (sharp.lids && !sharp.lidsIn) { upload(gl, tex.fineLids, sharp.lids); sharp.lidsIn = true; } }
        if (!keepsUp(meta)) { dropSharp(); return; }
        // (The hidden one is put right, not the one that shows.)
        if (Math.abs(between(video.currentTime, meta.mediaTime)) > 0.12 && !video.seeking) video.currentTime = (meta.mediaTime + 0.06) % META.seconds;
        frameIn(meta.mediaTime);
        next();
      });
      next();
    } catch { if (mine()) dropSharp(); }
  }
  /** Back to the usual one. */
  function dull() {
    sharp.turn++;
    sharp.busy = false;
    if (sharp.v && !sharp.v.paused) sharp.v.pause();
    if (sharp.on) { sharp.on = false; seen = video.currentTime; fresh = true; }
  }
  /** Whether the device really keeps up with it. */
  function keepsUp(meta) {
    const now = performance.now(), n = meta.presentedFrames || 0, was = sharp.from;
    if (!was || now - was.at > 6000) { sharp.from = { at: now, n }; return true; }
    if (now - was.at < 4000) return true;
    sharp.from = null;
    return (n - was.n) / ((now - was.at) / 1000) > 0.7 * META.fps;
  }

  // ---- the film for Contact, where the form stands beside the head (kit.turn: iPads on their side). There the head turns toward the form as it
  // makes room for it, with the scroll, as desktop's does (shaders.js TURNING). It is as large as the usual film, has the same nine seconds and plays in its
  // place, so there is still one film to decode; at rest a finer one of the turned head shows, as elsewhere. On an M1 iPad Pro it cost no frames.
  // The two change places behind Work's cards or an open project, where nothing of them is seen. It is fetched on a quick line once the page has left
  // the top, whole before it is used, so it can't stall, and started up while the page rests (that takes a moment's work). It waits for nothing
  // else: it used to wait for a finer film to have come in time, and who scrolled down without a rest at the top never saw the head turn.
  // Without it (late, failed) the head faces us, as in portrait.
  const turn = { v: null, coming: false, drawn: false, by: -1, blob: null, tries: 0, starting: false, late: false, eased: 1 }; // (by: degrees now; -1: the usual film. late, eased: turnLate)
  const TURNS = !!kit.turn && !!hevc && !reduced && CSS.supports('-webkit-touch-callout', 'none');
  const turnable = () => TURNS && turn.may && !stage() && moves();
  async function fetchTurn() {
    turn.coming = true;
    const line = new AbortController(), late = setTimeout(() => line.abort(), 9e4);
    try {
      [turn.blob, turn.lids] = await Promise.all([fetch(kit.turn.film, { signal: line.signal, priority: 'low' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }), picture(kit.turn.lids)]);
    } catch { if (++turn.tries < 3) setTimeout(() => { turn.coming = false; }, 5000 * turn.tries); } finally { clearTimeout(late); }
  }
  async function startTurn() {
    turn.starting = true;
    const src = URL.createObjectURL(turn.blob);
    const start = async (v) => {
      try { await Promise.race([prime(v), new Promise((_, no) => setTimeout(() => no(new Error('late')), 1e4))]); return v; } // (a broken one may never say so)
      catch (e) { v.pause(); v.remove(); throw e; }
    };
    const plain = async () => { const v = reel(); v.loop = true; v.src = src; document.body.append(v); return start(v); };
    try {
      const v = await (decodes ? start(decoded([src])) : plain().catch((e) => { if (refused(e)) return start(decoded([src])); throw e; }));
      v.addEventListener('error', () => { if (turn.v === v && v !== video) turn.v = null; });
      turn.v = v;
      kick();
    } catch { if (++turn.tries < 3) turn.starting = false; else URL.revokeObjectURL(src); }
  }
  let later = 0;
  /** Gets it, and its first picture onto the graphics chip: at the earliest once the page has left the top. */
  function readyTurn(now, vh) {
    if (turn.drawn || !turnable() || !playing || page < 0.5 * vh) return;
    if (!turn.coming && (sharp.proven || !sharp.all.length)) fetchTurn(); // (not beside a finer film, which is timed)
    if (!turn.blob) return;
    const rests = now - movedAt;
    if (touching || rests < REST_AFTER) { clearTimeout(later); later = setTimeout(kick, REST_AFTER + 20 - (touching ? 0 : rests)); return; }
    if (turn.v) drawTurn(); else if (!turn.starting) startTurn();
  }
  function drawTurn() { upload(gl, tex.turn, turn.v); upload(gl, tex.turnLids, turn.lids); turn.drawn = true; }
  /** Which of the two the page is at; whether it changed. unseen: they may change places. (Above Work they always may: the usual one has the red light.) */
  function pickFilm(L, unseen) {
    const to = y > L.top[3] + 0.5 * L.height[3] && turnable() && turn.v && turn.drawn ? turn.v : usual;
    if (to === video || !(unseen || (to === usual && y < L.top[3]))) return false;
    dull();
    if (!video.paused) video.pause();
    video = to;
    turn.eased = 1;
    fresh = wrapped = false; seen = blink = -1;
    return true;
  }
  /** For who went by Work before the film was ready (in one go, or by a link to Contact): the head stood there looking straight ahead until they
   *  had been back. Once the page rests, the film is set down a little ahead of the usual one, as a finer one is (sharpen), and takes over at the
   *  same second, the head still facing us. Then it turns by itself. */
  async function turnLate() {
    const v = turn.v, from = movedAt, mine = () => turn.v === v && video === usual && resting && movedAt === from && !away && !document.hidden && !lost;
    turn.late = true;
    try {
      const there = v instanceof DecodedFilm ? null : new Promise((ok, no) => { v.addEventListener('seeked', ok, { once: true }); setTimeout(() => no(new Error('late')), 5000); });
      v.currentTime = (usual.currentTime + LEAD) % META.seconds;
      await there;
      while (mine() && between(v.currentTime, usual.currentTime) > LATE) await new Promise(requestAnimationFrame);
      if (mine()) { await v.play(); await new Promise((shown) => v.requestVideoFrameCallback(shown)); }
      if (!mine()) { if (video !== v) v.pause(); turn.late = false; return; } // (the page moved on: at its next rest)
      dull();
      usual.pause();
      video = v;
      turn.eased = 0;
      seen = v.currentTime; blink = -1; wrapped = false; fresh = true;
      lastFrame = performance.now();
      nextFrame();
      kick();
      turn.late = false;
    } catch { if (video !== v) v.pause(); } // (and not again)
  }

  // ---- the intro's film: as the lights come on the head comes up from looking down and opens its eyes, as desktop's does
  // (tools/phone/film.mjs RISE). It has the loop's own sheet, so it is simply shown in the loop's place, which starts beside
  // it, from the second it leads into, and takes over at its end. (On its side: the still picture does.)
  let rise = null; // { v, fresh, running, over }
  let coming = null; // its film while it is on its way
  async function findRise() {
    const v = coming = reel(), [film, film264] = kit.rise(S.upright), from = performance.now();
    const go = (url) => { if (coming !== v) throw new Error('given up'); v.src = url; return prime(v); };
    document.body.append(v);
    try {
      if (hevc) await go(film).catch((e) => { if (e?.name === 'NotAllowedError') throw e; return go(film264); });
      else await go(film264);
      await whole(v);
      lineIs(META.rise.bytes, from);
      return v;
    } catch (e) {
      v.remove(); v.removeAttribute('src'); v.load(); // (or it goes on downloading)
      if (coming !== v || !refused(e)) return null;
      decodes = true;
      const own = coming = new DecodedFilm([film264, film]);
      return prime(own).then(() => own, () => { own.remove(); return null; });
    }
  }
  /** All of a short film is in, or so the browser says it can play it through (Safari may say no more than that). Started with its first
   *  picture, as it was, it stuttered on a slow line, with the loop coming beside it. */
  let wholeBy = Infinity;
  async function whole(v) {
    for (let enough = 0; coming === v;) {
      const b = v.buffered, now = performance.now();
      if (b.length && b.end(b.length - 1) >= v.duration - 0.1) return;
      if (now > wholeBy && b.length && b.end(b.length - 1) > 0.6 * v.duration) return; // (the rest comes in the dark and as it plays)
      if (v.readyState >= 4) { enough ||= now; if (now - enough > 400) return; } else enough = 0;
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  let line = Infinity; // Mbit/s, by the intro's film (Infinity: not known, or from the browser's own store)
  const lineIs = (size, from) => { line = size * 8 / 1000 / Math.max(1, performance.now() - from); };
  /** How much later than now the opening has to be (ms) for the loop, asked for just now, to be there when it is needed and not to run dry. */
  function headStart() {
    const all = META.bytes * 8 / 1e6 / line;
    return 1000 * Math.max(0, LOOP_FIRST * all + LOOP_STARTS - RUNWAY, all - RUNWAY - META.seconds);
  }
  /** The loop waits at the place where it takes over; a tap may not have come yet, and then it does without. */
  let placed = false;
  function place() {
    if (placed) return;
    placed = true;
    const wait = () => { video.currentTime = META.rise.from; prime(video).then(() => { if (wanted) play(); }, () => {}); };
    if (video.readyState) wait(); else video.addEventListener('loadedmetadata', wait, { once: true });
  }
  /** Until the loop is in (or it has had the line long enough, or the visitor goes on down the page). */
  const loopThrough = () => new Promise((done) => {
    const from = performance.now(), look = setInterval(() => {
      const b = video.buffered;
      let has = 0;
      for (let i = 0; i < b.length; i++) has += b.end(i) - b.start(i);
      if (has > 0.95 * META.seconds || window.scrollY > 40 || performance.now() - from > ALONE_WITHIN) { clearInterval(look); done(); }
    }, 250);
  });
  /** Too late: it stops coming, so what is needed next has the line. */
  function giveUpRise() { const v = coming; coming = null; if (v?.src) { v.removeAttribute('src'); v.load(); } v?.remove(); }
  /** Whether its frame really reaches the picture: the middle of its depth, which is the face. */
  function reaches(v) {
    if (v.videoWidth < META.w) return false; // (WebKit on Windows: see draw)
    upload(gl, tex.film, v);
    const fb = gl.createFramebuffer(), px = new Uint8Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.film, 0);
    gl.readPixels(Math.round(0.75 * v.videoWidth), Math.round(0.6 * v.videoHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return px[0] > 40;
  }
  function takeRise(v) {
    if (!reaches(v)) { v.remove(); showStill(); return; }
    rise = { v, fresh: false, running: false, over: false };
    if (moves()) place();
  }
  function startRise() {
    if (!rise || rise.running) return;
    rise.running = true;
    rise.at = rise.from = performance.now();
    runRise();
  }
  function runRise() {
    const r = rise, { from, lead, lasts } = META.rise;
    const next = () => { if (rise !== r || r.v.ended) return; if (r.v.requestVideoFrameCallback) r.v.requestVideoFrameCallback(frame); else requestAnimationFrame(() => frame()); };
    const frame = (_, meta) => {
      if (rise !== r) return;
      const t = (meta ? meta.mediaTime : r.v.currentTime) - lead;
      r.fresh = true; r.at = performance.now();
      if (moves() && t >= Math.min(0.5, video.currentTime - from) - 0.02) play();
      if (t >= lasts - 0.01) { r.over = true; if (!moves()) showStill(); }
      kick();
      next();
    };
    r.v.play().then(next, () => { if (rise === r) { endRise(); play(); } });
  }
  function endRise() { if (rise) { rise.v.pause(); rise.v.remove(); rise = null; } }

  const rest = () => { wanted = false; if (!video.paused) video.pause(); dull(); };
  for (const type of ['touchend', 'click']) window.addEventListener(type, () => { barred = false; if (wanted && video.paused) play(); }, { passive: true });
  function showStill() { endRise(); upload(gl, tex.film, moves() ? pictures.first : pictures.wide); playing = false; flatFor = true; }

  // ---- the words
  let words = null, talk = null, wordsAt = -1e9;
  function setWords() {
    const now = performance.now();
    if ((words && (talk || !stage())) || now - wordsAt < 300) return;
    wordsAt = now;
    const put = (t, w) => { if (w) { upload(gl, t, w.canvas, { premultiply: true, mips: true }); w.canvas.width = w.canvas.height = 1; } return w; };
    if (!words) {
      words = put(tex.words, sectionWords(Math.min(window.devicePixelRatio || 1, 2)));
      if (words && kit.molten && !reduced) {
        const m = words.molten;
        m.field().then((data) => { // (until it is there the words are whole)
          if (words?.molten !== m) return; // (a new size meanwhile)
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex.field);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, m.w, m.h, 0, gl.RGBA, gl.HALF_FLOAT, data);
          m.there = true;
        });
      }
    }
    if (!talk && stage()) talk = put(tex.talk, talkWords(Math.min(window.devicePixelRatio || 1, 2)));
  }

  /** Where the words' way in is with the scroll (moltenWords.js): how far the small line and the big words have come, 0..1. */
  let come = -1;
  function wordsStep(dt, L, vh) {
    const to = moltenPlace(reduced ? 9 : 1 + (y - (L.pageTop[1] || 0)) / vh, COVER.matches);
    come = come < 0 || dt > 0.3 ? to : follow(come, to, dt);
    if (come !== to) settling = true;
    return ['eye', 'beyond'].map((key) => moltenProgress(key, come, COVER.matches));
  }

  const leaves = kit.clearEdges ? LEAVES.clear : LEAVES.faded;

  // ---- a frame
  const state = { lit: 1, lid: -1, zoom: 1, sparks: 0 }; // (lit, lid, zoom: the intro's: intro.js)
  let y = 0, page = 0, movedAt = -1e9, time = 0, last = 0, covered = false, settling = true;
  let unseen = false; // (it was behind an open project)
  const colours = { rooms: null };

  /** Where the edge of Contact's light is: just behind the scroll. */
  let front = -Infinity;
  function easeFront(raw, dt) {
    const to = Math.max(DAWN.low, Math.min(DAWN.high + DAWN_BEHIND + 0.1, raw));
    if (reduced || front === -Infinity) front = to;
    front += (to - front) * (1 - Math.exp(-dt / DAWN_EASE));
    front = Math.max(to - DAWN_BEHIND, Math.min(to + DAWN_BEHIND, front));
    if (Math.abs(to - front) < 2e-3) front = to; else settling = true;
    return front;
  }

  /** How far LET'S TALK has come in, 0..1. */
  let talkIn = false, talkAt = 0;
  function talkStep(dt, vh) {
    const near = (S.stuckTo - page) / vh;
    talkIn = near < (talkIn ? TALK.off : TALK.from);
    talkAt = reduced ? +talkIn : clamp01(talkAt + (talkIn ? dt / TALK.takes : -dt / TALK.leaves));
    if (talkAt > 0 && talkAt < 1) settling = true;
    return 1 - (1 - talkAt) ** 3;
  }

  function step(now) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now; time += dt;
    const L = pageLayout();
    layTrack(L);
    const at = Math.max(0, window.scrollY || 0);
    if (at !== page) { page = at; movedAt = now; }
    // y: where the scene has the page, just behind it (at once where the scene was out of sight, or the page jumped).
    y = covered || reduced || Math.abs(page - y) > 2 * S.vh ? page : y + (page - y) * (1 - Math.exp(-dt / EASE));
    y = Math.max(page - BEHIND * S.vh, Math.min(page + BEHIND * S.vh, y));
    if (Math.abs(page - y) < 0.25) y = page;
    return { dt, L, vh: S.vh, k: S.vh / S.all };
  }

  function draw(now) {
    if (!parts || lost || gl.isContextLost()) return;
    const { dt, L, vh, k } = step(now);
    if (L.n < 6) return;
    settling = y !== page;
    sunForScroll(sun, y, L, { vw: S.w, vh, canvasH: S.all });
    sun.y -= S.up / S.all;
    const th = theme.step(dt, sun, easeFront(dawnFront(page, talkTop(L), vh), dt));
    const calm = stepSceneCalm(dt), dawn = th.dawn;
    if (calm > 0.0005 && calm < 0.9995) settling = true;
    // (What it writes to the page comes after all that is read from it, or the browser works the page out twice a frame.)
    const tell = topColour(dawn, calm);
    if (tell) queueMicrotask(tell);

    // Nothing of it in sight: under Work's veil, or the page has gone on past it.
    const veil = veilEdges();
    const gone = page > S.stuckTo + S.h, hidden = veil.visible && veilDarkAt(0) > 0.996 && veilDarkAt(100) > 0.996; // (what lies behind Safari's bars goes by the page's area beside it: FINISH, uVeilIn)
    if (gone || hidden) {
      if (!gone && !covered) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      covered = true;
      if (!gone) { pickFilm(L, true); readyTurn(now, vh); }
      if (state.lit >= 1) { endRise(); rest(); }
      return;
    }
    const other = pickFilm(L, unseen);
    unseen = false;
    if (covered || other || !wanted) { covered = false; if (!rise && (state.lit > 0 || state.lid < 0)) play(); }

    // ---- the picture's frame: the scene's units on the canvas
    const p = progressForScroll(y, L, vh);
    const end1 = L.top[0] + L.height[0], end2 = L.top[1] + L.height[1];
    const zoom = state.zoom * (y <= end1 ? 1 - 0.05 * y / end1 : y <= end2 ? 0.95 + 0.05 * (y - end1) / (end2 - end1) : 1);
    const { span, low } = kit.view(S.upright), wide = span / zoom * S.w / S.h;
    const shift = stage() ? 0 : contactShift(y, L, vh), aside = shift * contactShiftUnits(wide); // (the head makes room for the form beside it)
    const each = span / zoom / S.h, tallAll = each * S.all; // (units: a px of the page, the whole canvas)
    const view = { h: tallAll, w: wide, cx: -aside - (kit.centre || 0), cy: low + span / 2 - span / zoom / 2 - S.down * each + tallAll / 2 };
    const f = frameOf(), fh = tall(f);
    const uView = [view.w / f[2], (view.cx - f[0] - view.w / 2) / f[2] + 0.5, view.h / fh, (view.cy - view.h / 2 - f[1]) / fh];

    const at = (px) => (px + S.up) / S.all; // px down the page's area, as a share of the canvas

    // ---- the lights
    const dawning = dawn.on > 0;
    const on = dawn.on === 2 ? 0 : sun.full && !dawning ? 2 : sun.none ? 0 : 1;
    const cover = {
      uIridOn: on, uIridZone: [sun.x, sun.y, sun.none ? -9 : sun.r, sun.lag], uIridPick: [0, 1, 0, 1], uIridTurn: 1, uIridTime: time,
      uIridRes: [S.pw, S.ph], uDawn: [1 - at((1 - dawn.front) * vh), DAWN.soft * k, dawn.over, dawn.on],
    };
    const bright = dawning ? (dawnCover(dawn.front, 0.15) + dawnCover(dawn.front, 0.5) + dawnCover(dawn.front, 0.85)) / 3 : 0;
    const red = sun.share * (1 - bright);

    if (turn.eased < 1) { turn.eased = Math.min(1, turn.eased + dt / TURN_LATE); settling = true; }
    const turned = turn.by = video === usual ? -1 : TURN * shift * smooth(0, 1, turn.eased);

    // ---- 1. the room and the head
    // (WebKit on Windows hands over frames at the element's size, 2 px: the still picture stays there.)
    if (fresh && playing && (!rise || rise.over) && video.readyState >= 2 && video.videoWidth >= META.w && !(live?.share >= 1)) { shownAt = seen; endRise(); upload(gl, sharp.on ? tex.fine : video === usual ? tex.film : tex.turn, sharp.on ? sharp.v : video); fresh = false; flatFor = true; }
    if (rise?.fresh) { upload(gl, tex.film, rise.v); rise.fresh = false; flatFor = true; }
    const film = sharp.on ? tex.fine : video === usual ? tex.film : tex.turn, aturn = turned >= TURN / 2, lids = aturn ? tex.turnLids : sharp.on && sharp.lidsIn ? tex.fineLids : tex.lids;
    const look = looks && lookStep(dt, now, [dawn.on !== 2 && on !== 2 && 'dark', on > 0 && 'red', dawning && 'light'].filter(Boolean));
    composed = sizes[+resting];
    composed.size(S.pw, S.ph);
    composed.into();
    parts.compose.use({
      ...cover, uFilm: film, uSolo: +sharp.on, uTurn: sharp.on ? -1 : turned, uRooms: tex.rooms, uRoomAt: [S.all / S.h, -S.down / S.h], uLidsMap: lids, uUnlit: tex.unlit, uView, uTexel: [0.5 / META.w, 0.5 / META.h],
      uLit: state.lit, ...look,
      uLids: aturn ? META.turn.lids : META.lids, uLid: lid = lidNow(now), uLidRows: META.blink, uLidCols: aturn ? 1 : 3,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- 2. its blurred copies
    const flat = sun.full && !dawning;
    const foot = FOOT.levels * (1 - red), footHigh = (FOOT.height * S.h + S.down) / S.all;
    const mode = getGlassModeForProgress(p), T = afterWorkTimeline(L, vh);
    const landing = smooth(T.landingFrom, T.landingTo, y), behind = smooth(T.leave, T.behind, y), through = mode.effectProgress * (1 - landing);
    if (!flat || foot > 0.002 || calm > 0.0005) blurSteps((1 - smooth(0, 1, through) * (1 - behind)) * (1 - calm), foot > 0.002 ? footHigh : 0);

    // ---- 3. the glass and all that is on it
    const stuck = Math.min(y, S.stuckTo); // (past there the words leave with the canvas)
    const near = (w) => w && w.top + 1.1 * w.height > stuck - S.up && w.top - 0.1 * w.height < stuck + S.h + S.down; // (a little more: the zoom)
    // (LET'S TALK doesn't climb behind the head: it comes in where it stays, above it, once the light is there.)
    const talking = talk ? talkStep(dt, vh) : 0;
    const shown = near(words) ? words : talking > 0 ? talk : null;
    const isTalk = shown === talk && !!shown;
    const came = words && kit.molten ? wordsStep(dt, L, vh) : [1, 1]; // (also while they are off the screen: it must not catch up in sight)
    const wordsTop = !shown ? 0 : isTalk ? talk.top - S.stuckTo + (1 - talking) * TALK.rise * vh : shown.top - stuck;
    const flute = computeFluteWidthPx(GLASS, S.w);
    const whole = S.pw === canvas.width && S.ph === canvas.height;
    if (whole) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.pw, S.ph); } else { smaller.size(S.pw, S.ph); smaller.into(); }
    parts.finish.use({
      inputBuffer: composed.tex, texelSize: [1 / S.pw, 1 / S.ph], tBlur1: steps[0].tex, tBlur2: steps[1].tex, tBlur3: steps[2].tex, tBlur4: steps[3].tex,
      tPebble: tex.pebble, uFilm: film, uSolo: +sharp.on, uView, uTexel: [0.5 / META.w, 0.5 / META.h], ...look,
      resolution: [S.w, S.all], depthD0: PANE[0], depthD1: PANE[1], depthMaskDebug: 0, gradientStop1Distance: GLASS.gradientStop1Distance, gradientStop2Distance: GLASS.gradientStop2Distance,
      scrollProgress: through, scrollRefractionMultiplier: 3, splitScreenMode: landing < 1 && mode.splitScreen ? 1 : 0, splitScreenBoundary: mode.boundary, rightSideProgress: mode.rightSideProgress,
      matteStrength: GLASS.matteStrength * (1 - 0.8 * bright), matteBackground: GLASS.matteBackground, bgDepthStart: GLASS.bgDepthStart, bgDepthEnd: GLASS.bgDepthEnd,
      fluteWidthPx: flute, lens: GLASS.lens, soft: GLASS.soft, shade: GLASS.shade, spec: GLASS.spec * (1 - 0.5 * bright), valley: GLASS.valley, groove: GLASS.groove,
      frost: frostForScroll(p), pebblePx: GLASS.pebblePx, uCalm: calm, uWhole: WHOLE_GLASS.matches ? 1 : 0, uFluteScale: fluteScaleForScroll(y, L, vh, T), uPaneBehind: behind,
      uSun: [sun.x, sun.y, sun.none ? 0 : sun.r, sun.none || dawning ? 0 : 1], uSunAll: 0,
      uFoot: [footHigh, foot, at(0.72 * S.h), dawning && stage() ? dawnCover(dawn.front, 0) * smooth(S.stuckTo - 0.6 * vh, S.stuckTo - 0.1 * vh, page) : 0], uIvoryBy: at(0.985 * S.h),
      uFlat: 0, uAll: through >= 1 && behind <= 0 && sun.none && calm >= 0.999 ? 1 : 0, uTone: 0.3 * calm * (1 - bright),
      uWords: isTalk ? tex.talk : tex.words,
      uField: tex.field, uMolten: shown === words && words?.molten.there ? [came[1], words.molten.split, time % 1000, S.w / S.pw] : [1, 0, 0, 1],
      uWordsZoom: shown === words && words && kit.molten && !reduced ? [1 / wordsZoom(1 + (y - (L.pageTop[1] || 0)) / vh, COVER.matches), at(wordsTop + words.middle)] : [1, 0],
      uPens: words ? [...words.molten.halves, ...came] : [1, 1, 1, 1], uTagline: words ? words.molten.tagline : [2, 2, 2, 2],
      uWordsAt: shown ? [at(wordsTop), shown.height / S.all, shown.scale, isTalk ? talking : 1] : [2, 1, 1, 0],
      uWordsBlur: shown && !isTalk ? [at(Math.max(leaves[0], Math.min(shown.rest - 2, leaves[1]))), at(-S.up), 12] : [3, 2, TALK.blur * (1 - talking)],
      uWordsSeen: [isTalk ? 0 : red, HEAD_LAG * sun.lag],
      uVeilIn: [at(0), at(vh)], uVeil: veil.visible ? [at(veil.t * vh / 100), at(veil.b * vh / 100), 0.2 * k, 1] : [0, 0, 1, 0],
      uScrim: [0.15 * calm, at(0.48 * vh), k], uGrain: grainStrength(bright, S.dpr, HELD),
      uEdge: edge ? [...edge.map((v) => v / 255), edged] : [0, 0, 0, 0], uEdgeHigh: edged > 0 ? EDGE / S.all : 0,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sparks.draw({
      time, amount: sparkAmount(L, vh, dt, calm) * (1 - bright), view, lift: y / vh * view.h * k, px: view.h / S.ph, depth: composed.tex, shared: cover,
    });
    if (!whole) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smaller.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, S.pw, S.ph, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    }

    if (sharp.may) {
      let light = dawning ? (dawn.over === 1 && dawnCover(dawn.front, 1.1) >= 1 ? 2 : -1) : sun.full ? 1 : sun.none ? 0 : -1;
      if (turned > 0) light = light === 2 && turned === TURN ? 3 : -1;
      if ((sharp.on || sharp.busy) && light !== sharp.light) dull();
      if (light >= 0 && !sharp.busy && !sharp.on && resting && now - movedAt > SHARP_AFTER && playing && !rise) {
        const v = sharpFilm(light);
        if (v) { sharp.v = v; sharp.light = light; sharpen(); }
      }
    }
    readyTurn(now, vh);
    if (turn.drawn && turn.v && !turn.late && video === usual && resting && playing && !rise && turnable() && now - movedAt > SHARP_AFTER && y > L.top[3] + 0.5 * L.height[3]) turnLate();

    // (Without the footage running, sideways, the sparks and what eases as the page rests need frames of their own.)
    if (state.lit < 1 || (!playing && (!reduced || now - movedAt < 1000))) settling = true;
  }

  /** Where the head looks, and its relief for it, made from the film's frame (flatFor: there is a new one). */
  let lid = -1, blank = null;
  function lookStep(dt, now, lights) {
    const up = moves() && state.lit >= 1 && !rise, { at, lead, steady, moving } = looks.step(dt, seen, live?.whole, !!live);
    // (While both show, its very frame; the real head alone also goes between two of them.)
    const film = live?.share >= 1 ? seen + Math.min(0.033, Math.max(0, (now - lastFrame) / 1000)) : shownAt;
    const real = live?.step(dt, { lights, may: up && playing, rested: now - movedAt, film, at: at.map((v) => v * 180 / Math.PI), lead, steady, blink: lid }) || { share: 0 };
    if (real.share > 0 && real.share < 1) settling = true;
    if (!blank) { blank = texture(gl); upload(gl, blank, new ImageData(1, 1)); }
    const on = real.share < 1 && moves() && state.lit >= 1 && (!rise || rise.over) && (at[0] || at[1]);
    if (moving) settling = true;
    if (on && flatFor) {
      flatFor = false;
      const [a, b] = relief, w = 96, h = Math.round(w * META.h / META.w), uCell = [1 / w, 1 / h];
      for (const [to, uSource, uStep] of [[a, tex.film, [0, 0]], [b, a.tex, [1 / w, 0]], [a, b.tex, [0, 1 / h]]]) {
        to.size(w, h); to.into();
        parts.relief.use({ uSource, uStep, uCell });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    return { uLive: real.share, uLiveDark: real.dark || blank, uLiveRed: real.red || blank, uLiveDay: real.light || blank, uLiveDepth: real.depth || blank, uRelief: relief[0].tex, uLook: on ? at : [0, 0], uNeck: [0.5 + NECK[0] / META.frame[2], 1 - (NECK[1] - META.frame[1]) / tall(META.frame), META.frame[2], tall(META.frame)] };
  }

  /** keep: how much of what stands in front of the glass is left out; footTo: up to there none is. */
  function blurSteps(keep, footTo) {
    // (Its sizes follow the page's pixels, not the canvas's, so the blur is the same at any density.)
    let w = Math.max(2, Math.round(S.w / 2)), h = Math.max(2, Math.round(S.all / 2)), from = composed;
    for (let i = 0; i < 4; i++) {
      half[i].size(w, h); steps[i].size(w, h);
      if (i === 0) {
        steps[0].into();
        parts.down.use({ uSource: composed.tex, uStep: [1 / composed.w, 1 / composed.h], uPane: [...PANE, keep], uFootTo: footTo });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        from = steps[0];
      }
      half[i].into();
      parts.blur.use({ uSource: from.tex, uStep: [1 / w, 0] });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      steps[i].into();
      parts.blur.use({ uSource: half[i].tex, uStep: [0, 1 / h] });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      from = steps[i];
      w = Math.max(2, Math.round(w / 2)); h = Math.max(2, Math.round(h / 2));
    }
  }

  /** The lids' picture for this frame: the intro's, or a blink as the footage starts over, if the page is at rest. */
  function lidNow(now) {
    if (!moves()) return -1;
    if (state.lid >= 0) return state.lid;
    if (wrapped) { wrapped = false; blink = playing && now - movedAt > STILL_FOR * 1000 && !sun.between ? 0 : -1; }
    if (blink < 0 || !playing) return -1;
    const i = Math.round(seen * META.fps);
    if (i >= META.blink) { blink = -1; return -1; }
    return i;
  }

  function sparkAmount(L, vh, dt, calm) {
    if (reduced) return 0;
    let a = SPARKS[0];
    for (let i = 1; i < Math.min(L.n, SPARKS.length); i++) { const at = L.top[i] - vh / 2; a += (SPARKS[i] - SPARKS[i - 1]) * smooth(at - 0.4 * vh, at + 0.4 * vh, y); }
    state.sparks = state.lit < 1 ? 0 : Math.min(1, state.sparks + dt / 2.5);
    return a * state.sparks * state.sparks * (1 - 0.85 * calm);
  }

  // ---- the colour at the top of the picture, for the browser's bar beside it (the live scene reads it off its picture, screenEdges.js, which
  // stalls it: here it is worked out)
  const barColour = UNDER_BARS ? null : document.querySelector('meta[name=theme-color]'); // (what other browsers colour their bar by)
  const topShown = { page: '', bar: '' };
  let edge = null, edged = 0; // tablets: what the picture runs into there, over EDGE px, and how much
  const EDGE = 40;
  const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(v * k)).join(' ')})`;
  /** Returns what writes it to the page. */
  function topColour(dawn, calm) {
    const R = colours.rooms;
    if (!R) return null;
    const [dark, red, light] = R, day = dawn.on ? (dawn.over ? dawnCover(dawn.front, 1) : 0) : 0;
    const sunHere = sun.none ? 0 : sun.full ? 1 : kit.bar ? sunAlong(1 - S.up / S.all) : +(Math.hypot(0.5 * S.w / S.all, 1 - S.up / S.all - sun.y) < sun.r);
    const before = dark.map((v, i) => v * state.lit + (red[i] - v * state.lit) * sunHere), c = day > 0 ? (day < 1 ? sunrise(before, light, day) : light) : before;
    const keep = (1 - 0.65 * 0.15 * calm * (1 - day)) * (1 - veilDarkAt(0));
    let page, bar = rgb(c, keep);
    if (kit.bar) {
      // The colour of Safari's bar, at every frame (barColour.js). Where the bar won't take the light room's, it stays as it was until that has
      // all of the top, or it would go through peach and drop to black on the way.
      const full = day >= 0.999, on = (full ? light : day > 0 && !barTakes(light) ? before : c).map((v) => v * (full ? 1 : keep));
      page = bar = rgb(on);
      edge = on;
      edged = barTakes(light) ? 1 : 1 - day; // (Safari's own black bar then lies beside the light room, with nothing dark over that)
    } else page = rgb(day > 0.5 ? light : sunHere ? red : dark); // (in one step: Safari paints the whole page again for it. It shows only past the page's ends, and under the status bar before iOS 26.)
    return () => {
      if (page !== topShown.page) { topShown.page = page; document.body.style.backgroundColor = page; }
      if (bar !== topShown.bar) { topShown.bar = bar; if (barColour) barColour.content = bar; }
    };
  }
  /** How much of the width the sun has at a height on the canvas. */
  function sunAlong(at) {
    const off = at - sun.y;
    return clamp01(Math.sqrt(Math.max(0, sun.r * sun.r - off * off)) / (0.5 * S.w / S.all));
  }
  async function readRooms(img) {
    await readable(img);
    if (img !== roomsNow()) return; // (turned since)
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    x.drawImage(img, 0, 0);
    const w = c.width / 3, at = (i, row) => { const d = x.getImageData(Math.round((i + 0.5) * w), row, 1, 1).data; return [0, 1, 2].map((k) => d[k] / (i === 0 ? 3 : 1)); };
    // (Beside Safari's bar, along all of its width.)
    const along = (i, row) => { const d = x.getImageData(Math.round(i * w), row, Math.floor(w), 1).data, s = [0, 0, 0]; for (let j = 0; j < d.length; j += 4) for (let k = 0; k < 3; k++) s[k] += d[j + k]; return s.map((v) => v / (d.length / 4) / (i === 0 ? 3 : 1)); };
    colours.rooms = [0, 1, 2].map((i) => (kit.bar ? along : at)(i, 2)); // (the dark room, the red, the light)
  }

  // ---- when
  let raf = 0, open = false, away = false, thinner = false, slow = 0, count = 0, before = 0, kept = false, idle = false;
  function kick() { if (!raf && open && !away && !document.hidden) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0;
    if (away || document.hidden) return; // (a project opened since it was asked for)
    if (idle && now - before < 12) { kick(); return; } // (on a screen of 120 frames a second every other one is enough for him)
    setWords();
    // (Before the picture is drawn, as a new size empties the canvas; and not in the middle of a scroll.)
    if (thinner && now - movedAt > RESIZE_AFTER) { thinner = false; density++; resize(); }
    if (kit.rest) {
      const still = !touching && now - movedAt > REST_AFTER && state.lit >= 1 && state.zoom === 1 && y === page && Math.max(0, window.scrollY || 0) === page;
      if (still !== resting) { resting = still; resize(); if (!still) dull(); }
    }
    draw(now);
    idle = !settling && !!live?.more(); // (only the real head wants the next frame: live.js, FULL)
    if (idle) settling = true;
    watch(now);
    if (settling) kick();
  }
  // How long the frames of a scroll take: on a phone that is behind, fewer pixels.
  function watch(now) {
    const gap = now - before;
    before = now;
    live?.frame(kept ? gap : 0); // (only between two frames that were asked for back to back: at rest it draws as the film does, 30 a second)
    kept = settling;
    if (now - movedAt > 40 || gap > 120 || state.lit < 1) return;
    count++; slow += gap > SLOW ? 1 : 0;
    if (count < 90) return;
    if (slow / count > 0.4 && density < kit.densities.length - 1) thinner = true;
    count = slow = 0;
  }
  window.addEventListener('scroll', kick, { passive: true });
  onVeilUpdate(kick);
  if (kit.rest) {
    window.addEventListener('touchstart', () => { touching = true; if (resting) kick(); }, { passive: true });
    for (const type of ['touchend', 'touchcancel']) window.addEventListener(type, (e) => { if (!e.touches.length) { touching = false; movedAt = Math.max(movedAt, performance.now()); } }, { passive: true });
  }
  window.addEventListener('resize', () => { if (measure()) { kick(); setTimeout(kick, 600); } }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { rest(); rise?.v.pause(); } else { if (rise?.running) { rise.at = rise.from = performance.now(); runRise(); } last = 0; covered = true; kick(); } });
  window.addEventListener('portfolio:project-overlay', (e) => { away = !!e.detail?.open; if (barColour) { barColour.content = '#0C0C0C'; topShown.bar = ''; } if (away) rest(); else { last = 0; covered = unseen = true; kick(); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; live?.lost(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; ask(); if (tex) { build(); kick(); } live?.back(gl, META); }); // (not built yet: that comes, below)
  // (What eases without the page moving: the scene stepping back behind copy, the page's length settling.)
  setInterval(() => { lookAfter(); kick(); }, LOOK_AFTER);

  measure(true);
  ask();
  // In the order they are needed, so that on a slow line nothing small waits behind something large: the pictures, then the film of
  // the head coming up, last the loop (3 MB), which starts a little before the opening on a slow line. All asked for at once, and
  // the level head only once the film was late, the last 26 kB came behind the loop: half a minute of loading screen at 1 Mbit/s.
  let alone = Promise.resolve(); // (the loop needs the line for itself until then)
  const ready = (async () => {
    const upright = S.upright, rooms = kit.rooms(true), roomsWide = kit.rooms(false);
    const names = { rooms, roomsWide: roomsWide !== rooms && roomsWide, lids: kit.lids, first: kit.first, wide: !moves() && kit.still, unlit: kit.down(upright), level: !reduced && kit.level(upright) };
    // The logo draws itself on this thread (Safari has no other for it), so until it is done nothing here takes longer than a frame has
    // to spare: the glass's grain is worked out a little at a time, the rest is put off till then. It lost the logo 0.1 to 0.9 s.
    let logo = false;
    drawn.then(() => { logo = true; });
    const grain = atLeisure(pebbleRows(), () => logo).then((p) => { pebble = p; });
    const files = Object.entries(names).filter(([, url]) => url), bytes = files.map(() => [0, 0]);
    const from = performance.now();
    const tell = () => { const sum = (i) => bytes.reduce((s, b) => s + (b[i] || (i ? A_PICTURE : 0)), 0); told('model', sum(0) / sum(1)); };
    await Promise.all(files.map(async ([k, url], i) => { pictures[k] = await pictureTold(url, (so, all) => { bytes[i] = [so, all]; tell(); }); }));
    told('model', 1);
    const mbit = bytes.reduce((s, b) => s + b[0], 0) * 8 / 1000 / Math.max(1, performance.now() - from);
    const since = performance.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), left = () => since + FILMS_WAIT - performance.now();
    const waits = META.rise.bytes * 8 / 1000 / (SHARED * mbit) < FILMS_WAIT - 500 ? FILMS_WAIT : RISE_WAIT;
    wholeBy = since + waits - 200;
    const found = reduced ? Promise.resolve(null) : findRise();
    found.then(() => { told('hdri', 1); });
    // On a slow line the loop comes right behind it, not only once the logo is drawn, and the opening waits until it has enough of a start.
    let loading = false;
    const loop = () => { if (!loading) { loading = true; load(mbit); } };
    const started = found.then(async (v) => {
      if (v && coming === v && moves() && upright === S.upright && line < SLOW_LINE) {
        loop(); place();
        alone = loopThrough();
        const from = performance.now(), ms = Math.min(headStart(), left());
        for (let t = 0; t < ms; t = performance.now() - from) { told('files', t / ms); await sleep(Math.min(100, ms - t)); }
      }
      told('files', 1);
    });
    await Promise.all([grain, drawn]);
    readRooms(roomsNow()).catch(() => {});
    build();
    // Without the film (it may not play, or is slow to come), the head is level from the start. It has as long as the loading screen
    // is up anyway (until: the logo's drawing), and FILMS_WAIT at least.
    let late = false;
    const v = await Promise.race([found, Promise.all([until, sleep(since + waits - performance.now())]).then(() => { late = true; return null; })]);
    if (late) giveUpRise(); else await started;
    loop();
    if (kit.still && !pictures.wide) picture(kit.still).then((i) => { pictures.wide = i; }, () => {});
    if (v && upright === S.upright) takeRise(v); else v?.remove();
    if (!rise && !reduced) { pictures.unlit = upright === S.upright ? pictures.level : await picture(kit.level(S.upright)); upload(gl, tex.unlit, pictures.unlit); }
    theme.ready();
  })();

  return {
    ready, state,
    /** Once the pictures further down may have the line (after `ready`). */
    get lineFree() { return alone; },
    /** Starts drawing (the first frame at once, under the loading screen). */
    start() { open = true; draw(performance.now()); },
    play, kick,
    /** The real head, out of sight until it is ready. */
    bringLive() { if (!decodes) live?.load(gl, META); },
    /** The film of the head coming up, if there is one: how long before the lights it has to start (s), and start(). */
    get rise() { return rise && { ahead: Math.max(0, META.rise.lead - rise.v.currentTime), start: startRise }; },
    get status() { return { y, come, page, size: [canvas.width, canvas.height], drawn: [S.pw, S.ph], dpr: S.dpr, vh: S.vh, stuckTo: S.stuckTo, playing, paused: video.paused, decodes, seen, rise: rise && { at: rise.v.currentTime, running: rise.running, over: rise.over }, src: video.currentSrc, line: sharp.line, fine: sharp.on ? ['dark', 'red', 'light', 'turned'][sharp.light] : null, resting, apart: sharp.on ? +between(video.currentTime, sharp.v.currentTime).toFixed(3) : null, sun: { ...sun }, front, state: { ...state, _gsap: undefined }, mode: theme.mode, words: !!words, talk: !!talk, turn: { may: !!turn.may, coming: turn.coming, there: !!turn.v, drawn: turn.drawn, on: video !== usual, by: +turn.by.toFixed(2) }, error: gl.getError() }; },
  };
}
