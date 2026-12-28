// Opens projects over the home page (and between projects) without leaving it, so the home page keeps its
// place: the same scroll position, the 3D scene and the music state are all still there on the way back.
//
// - Project pages (project-details-*.htm) are fetched and their content is placed in the overlay.
// - The Nexus case study has its own scripts and page scroll, so it runs in a full-screen frame in the overlay.
// - A card opens into its project's banner, and the banner closes into its card again (flight.js). The page is laid out underneath
//   meanwhile; what of it isn't there yet shows as shapes (projectSkeleton.js), so nothing ever waits for the network to start.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { createFlight, dip } from './flight.js';
import { skeletonPage } from './projectSkeleton.js';
import { nextBanner } from './projectNext.js';
import { projectMotion } from './projectMotion.js';
import { projectFor, PROJECTS, NEXUS_ENTRY } from './projects.js';
import { setRailContext, setRailItems, settleRail, scrollerContext, projectItems, docOffsetTop } from './sideRail.js';
import { homeRailContext } from './homeRail.js';
import './backButtonScroll.js';
import { FILMED } from './layout.js';
import { smoothWheel } from './scrollFeel.js';
import { bannerIn, fadeAsTheyCome, loadInOrder } from './projectMedia.js';
import { picturesWanted } from './fetchPictures.js';
import { scrollbarOver } from './pageScrollbar.js';
import { artOf } from './projectArt.js';
import { holdAt } from './underBars.js';

const HOME_TITLE = 'Jribh Shandilya | Interaction Designer';
const isTouch = () => !!(window.smoothScroll && window.smoothScroll.isTouchDevice) || matchMedia('(pointer: coarse)').matches;

let homeScroll = null;
let homeUrl = null;
let openKey = null; // the project in the overlay
let cameBy = null;  // the one it was opened with from the home page
// Set while "All projects" steps history back itself: that popstate is bookkeeping, not a move.
let ownBack = false;
let ownBackTimer = 0;

/** The page shown: { el (the overlay), wheel (its smooth scrolling), hero, main, frame }. */
let shown = null;
const after = (ms) => new Promise((r) => setTimeout(r, ms));

let navQueue = Promise.resolve();
function exclusive(task) {
  navQueue = navQueue.then(task, task);
  return navQueue;
}

function isSameOrigin(url) {
  try { return new URL(url, window.location.href).origin === window.location.origin; } catch { return false; }
}

function resolvePath(href) {
  const u = new URL(href, window.location.href);
  return `${u.pathname}${u.search || ''}${u.hash || ''}`;
}

function isOverlayOpen() {
  return !!window.__projectOverlayOpen;
}

/** A page to be, laid out under whatever shows and not seen (.is-waiting). */
function newPage() {
  const el = document.createElement('div');
  el.className = 'project-overlay is-waiting is-arriving';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  document.body.appendChild(el);
  // Project pages glide under the wheel like the home page does (the Nexus frame has its own).
  return { el, wheel: smoothWheel(el), hero: null, main: null, frame: null };
}
function removePage(page) {
  if (!page) return;
  page.bar?.destroy();
  page.wheel.destroy();
  page.el.remove();
}
/** It takes the place of what shows (behind the stage). */
function showPage(page) {
  if (shown !== page) removePage(shown);
  shown = page;
  page.el.id = 'project-overlay';
  page.el.classList.remove('is-waiting', 'is-next');
  document.body.classList.toggle('standalone-open', !!page.frame);
}

function setOverlayOpen(open) {
  window.__projectOverlayOpen = open;
  document.body.classList.toggle('project-overlay-open', open);
  if (!open) document.body.classList.remove('home-hidden');
  window.dispatchEvent(new CustomEvent('portfolio:project-overlay', { detail: { open } })); // sceneTheme.js, fetchPictures.js
}

/** The home page goes once a project's page lies over it and its text has come in: hiding it takes Safari a few frames. */
async function hideHome(page) {
  await after(400);
  if (isOverlayOpen() && shown === page) document.body.classList.add('home-hidden');
}

// ---------- Home scroll ----------

function getHomeScroll() {
  const ss = window.smoothScroll;
  if (ss && !ss.isTouchDevice && typeof ss.scrollCurrent === 'number') return ss.scrollCurrent;
  return window.scrollY || 0;
}

/** Keep the home page exactly where it was: it never scrolls while a project is open. */
function lockHome() {
  const ss = window.smoothScroll;
  if (ss && !ss.isTouchDevice) ss.stop();
  // Touch: the window scrolls the home page; stop it (and the browser bars moving) under the overlay.
  if (isTouch()) document.documentElement.classList.add('home-locked');
  holdAt();
}

function unlockHome(y) {
  const ss = window.smoothScroll;
  if (ss && !ss.isTouchDevice && ss.content) {
    ss.scrollTarget = y;
    ss.scrollCurrent = y;
    ss.content.style.transform = `translate3d(0, -${Math.round(y * 100) / 100}px, 0)`;
    if (ss.scrollbarContainer) ss.scrollbarContainer.scrollTop = y;
    ss.start();
  }
  document.documentElement.classList.remove('home-locked');
  holdAt(y);
  if (isTouch() && Math.abs((window.scrollY || 0) - y) > 1) window.scrollTo(0, y);
}

// ---------- Building the overlay ----------

async function fetchDoc(path, options) {
  const res = await fetch(path, { cache: 'no-store', ...options });
  if (!res.ok) throw Object.assign(new Error(`Failed to load ${path}: ${res.status}`), { answered: true });
  return new DOMParser().parseFromString(await res.text(), 'text/html');
}

// A project's first screen (its page, and its banner) is fetched as its card comes near, one after the other and behind whatever else
// is loading; at the latest as soon as the cursor is on its link (or a finger, or the keyboard's focus). So the skeletons are rarely seen.
const AHEAD_MS = 600000; // older than this, it is fetched again
const ahead = new Map();

/** The page that was asked for. On a poor line a request may stall for good, while a new one comes at once, so it is asked again after a
 *  while; and without a line, once there is one again. Only an answer that isn't the page ends it. wanted(): whether it still is. */
async function fetchProjectDoc(path, wanted = () => true) {
  const early = ahead.get(path);
  let tries = [early && performance.now() - early.at < AHEAD_MS ? early.doc.catch(() => fetchDoc(path)) : fetchDoc(path)];
  while (wanted()) {
    const came = await Promise.race([Promise.any(tries).catch((e) => e), after(4000)]);
    if (came instanceof Document) return came;
    if (came?.errors?.some((e) => e.answered)) throw came;
    if (came) { // (all of them failed: no line)
      await Promise.race([after(2500), new Promise((r) => window.addEventListener('online', r, { once: true }))]);
      tries = [];
    }
    if (tries.length < 3) tries.push(fetchDoc(path));
  }
  return null;
}

/** The banner's pictures, as this window shows them. */
const bannerUrls = (doc, base) => [...new Set([...doc.querySelectorAll('.project-details-hero img')].map((img) => {
  const other = img.parentElement.querySelector(':scope > source[media]');
  return new URL(other && matchMedia(other.media).matches ? other.getAttribute('srcset') : img.getAttribute('src'), base).href;
}))];

/** Resolves when it is in. priority: 'low' behind what the page itself needs, 'high' once it has been asked for. */
function fetchAhead(href, priority = 'high') {
  if (!href || !isSameOrigin(href) || navigator.connection?.saveData) return Promise.resolve();
  const project = projectFor(href);
  if (!project || project.key === openKey) return Promise.resolve();
  const standalone = project.key === 'nexus';
  const path = resolvePath(standalone ? new URL(NEXUS_ENTRY, document.baseURI).href : href);
  const had = ahead.get(path);
  if (had && performance.now() - had.at < AHEAD_MS) return had.all;
  const base = new URL(path, window.location.href);
  const entry = { at: performance.now(), pictures: [] }; // (the pictures are held on to: the browser may let go of them otherwise)
  entry.here = false; // (all of it)
  entry.doc = fetchDoc(path, { priority, ...(standalone && { cache: 'default' }) }); // the case study's frame takes it from the cache
  entry.all = entry.doc.then((d) => {
    if (!standalone) {
      return Promise.all([...bannerUrls(d, base), ...(artOf(project.key)?.parts || []).map((p) => p.src)].map((url) => new Promise((done) => {
        const img = new Image();
        entry.pictures.push(img);
        img.fetchPriority = priority;
        img.onload = img.onerror = done;
        img.src = url;
      })));
    }
    // The case study runs in a frame of its own, which loads these itself: they only need to be in the cache. (Fetched, as
    // Safari doesn't know rel="prefetch".)
    return Promise.all([...d.querySelectorAll('script[src], link[rel="stylesheet"][href], link[rel="preload"][href]')]
      .map((n) => new URL(n.getAttribute('src') || n.getAttribute('href'), base))
      .filter((url) => url.origin === window.location.origin)
      .map((url) => fetch(url, { priority }).then((res) => res.blob())));
  }).then(() => { entry.here = true; }, () => { ahead.delete(path); });
  ahead.set(path, entry);
  return entry.all;
}

/** Each project as its card comes within a screen of the window. */
function fetchAsTheyComeNear() {
  const waiting = [];
  let busy = false;
  const pump = async () => {
    if (busy) return;
    busy = true;
    while (waiting.length) await Promise.race([fetchAhead(waiting.shift(), 'low'), after(8000)]); // (one that stalls doesn't hold the others up)
    busy = false;
  };
  const near = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { near.unobserve(e.target); waiting.push(e.target.getAttribute('href')); }
    pump();
  }, { rootMargin: '100% 0px' });
  document.querySelectorAll('a.work-card-link').forEach((a) => near.observe(a));
}

/** Puts a project's page into the overlay: the page itself, or its skeleton until that is there. */
function fill(page, { hero, main }) {
  page.hero = hero;
  page.main = main;
  page.el.replaceChildren(...[hero, main].filter(Boolean));
  page.el.scrollTop = 0;
}
const partsOf = (doc) => ({ hero: document.importNode(doc.querySelector('.project-details-hero'), true), main: document.importNode(doc.querySelector('.project-details-content'), true) });

/** Once the page itself is in the overlay: its strips' items, its pictures in order, what moves as it is read, and the next project at its end. */
function finish(page, doc, path, project) {
  const title = doc.querySelector('title')?.textContent?.trim();
  if (title) document.title = title;
  page.el.dataset.href = path;
  page.bar = scrollbarOver(page.el);
  fadeAsTheyCome(page.el);
  const watch = projectMotion(page.el);
  watch(page.main);
  const next = page.main.querySelector('.pj-nav'), href = next?.querySelector('a').getAttribute('href');
  bannerIn(page.hero).then(() => loadInOrder(page.main)).then(() => next && fetchAhead(href, 'low')).then(async () => {
    const early = next && page.el.isConnected && ahead.get(resolvePath(href)), banner = early && nextBanner(await early.doc, projectFor(href), href);
    if (!banner) return;
    next.remove();
    page.el.appendChild(banner);
    watch(banner);
    page.el.classList.add('has-next');
    window.__refreshCursorTargets?.(banner);
  }).catch(() => {});
  window.__refreshCursorTargets?.(page.el);
  setRailItems(projectItems(page.el));
}

/** The page's text fades in under its banner, as that comes to rest. onStage: the flight's stage still lies over the banner. The page's
 *  coloured glow reaches up over that, so it waits (glowIn). again: in place of its skeleton, whose "All projects" was there. */
function arrive(page, onStage, again) {
  const { el, main } = page, glow = main.querySelectorAll('.project-details-gradient');
  // (What the first screen shows, and that in its smallest parts: a page's text is one tall piece, too large to be faded whole.)
  const parts = [], gather = (e) => {
    if ([...glow].includes(e) || (again && e.matches('.pd-back-button'))) return;
    const r = e.getBoundingClientRect();
    if (e.tagName === 'PICTURE') { gather(e.querySelector('img')); return; } // (it has no box of its own)
    if (r.top > window.innerHeight || r.height === 0) return;
    if (r.height > 0.7 * window.innerHeight && e.children.length) [...e.children].forEach(gather); else parts.push(e);
  };
  [...main.children].forEach(gather);
  // (Pictures have a fade of their own, for when they come late: against this one it showed them at once.)
  gsap.fromTo(parts, { opacity: 0, transition: 'none' }, { opacity: 1, duration: 0.45, ease: 'power1.out', stagger: 0.03, clearProps: 'opacity,transition' });
  if (onStage) gsap.set(glow, { opacity: 0 }); else glowIn(page);
  el.classList.remove('is-arriving');
}
const glowIn = (page) => gsap.fromTo(page.main.querySelectorAll('.project-details-gradient'), { opacity: 0 }, { opacity: 1, duration: 0.9, ease: 'power1.inOut', clearProps: 'opacity' });


/** Loads the case study into its page's frame; resolves when its first screen is ready to show, which it says itself (portfolio.ts): its
 *  load event comes only after every font of the article. False if what came isn't the case study. */
function loadFrame(path, page) {
  const frame = document.createElement('iframe');
  frame.className = 'project-overlay-frame';
  frame.title = 'Case study';
  page.frame = frame;
  return new Promise((resolve) => {
    let done = false;
    const say = (ok) => { if (done) return; done = true; window.removeEventListener('message', heard); resolve(ok); };
    const heard = (e) => { if (e.source === frame.contentWindow && e.data?.type === 'portfolio:ready') requestAnimationFrame(() => say(true)); };
    window.addEventListener('message', heard);
    frame.addEventListener('load', async () => {
      let doc = null;
      try { doc = frame.contentDocument; } catch {}
      if (done) return;
      // (The browser's own page about a missing connection: asked again.)
      if (!doc?.body?.childElementCount) { setTimeout(() => { if (!done && frame.isConnected) frame.src = path; }, 2500); return; }
      // If the server answered with something other than the case study (e.g. the home page, which a dev
      // server started before .proxyrc.js existed returns for /nexus/), don't show it in the frame.
      if (doc && !doc.querySelector('#app')) {
        console.error(`Project router: ${path} did not return the case study. Is it built? (npm --prefix case-studies/nexus run build)`);
        say(false);
        return;
      }
      try { await doc.fonts.ready; } catch {}
      requestAnimationFrame(() => requestAnimationFrame(() => say(true)));
    });
    frame.src = path;
    page.el.appendChild(frame);
  });
}

/** The case study, loaded ahead while the cursor rests on its card: starting it takes the page a tenth of a second or two, which would
 *  hold up the way there. (Without a cursor it is loaded once that is over: the red and the picture of its demo stand there meanwhile.) */
let warm = null;
function warmUp(path) {
  if (warm || isOverlayOpen()) return;
  const page = newPage();
  warm = { path, page, ready: loadFrame(path, page) };
  const mine = warm;
  setTimeout(() => { if (warm === mine) coolDown(); }, 45000);
}
function coolDown() { if (warm) { removePage(warm.page); warm = null; } }

/** The picture that flew stays over the working demo until that is built, and goes along if the article is scrolled. */
function coverDemo(frame, src) {
  try {
    const doc = frame.contentDocument, demo = doc.querySelector('[data-demo="HeroDemo"]');
    if (!src || !demo || demo.dataset.built) return;
    const i = doc.createElement('img');
    i.alt = '';
    i.src = src;
    i.style.cssText = 'position:absolute;inset:0;z-index:5;width:100%;height:100%;object-fit:cover;object-position:top;pointer-events:none;transition:opacity .4s ease';
    demo.after(i);
    const built = new MutationObserver(() => { if (!demo.dataset.built) return; built.disconnect(); setTimeout(() => { i.style.opacity = 0; setTimeout(() => i.remove(), 450); }, 420); }); // (its own picture fades in meanwhile)
    built.observe(demo, { attributes: true, attributeFilter: ['data-built'] });
  } catch {}
}

/** The article's own headline is there at once: the stage has shown it already (flightScenes.js), and goes. */
function headlineThere(frame) {
  try { for (const e of frame.contentDocument.querySelectorAll('.hero-inner > *:not(.hero-frame)')) e.style.animation = 'none'; } catch {}
}

/** The home page's card of a project. */
const cardOf = (key) => [...document.querySelectorAll('#content a.work-card-link')].find((a) => projectFor(a.getAttribute('href'))?.key === key) || null;
/** Whether enough of a page's banner is on the screen to close into its card. */
function bannerInSight({ hero, frame }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (frame) { try { return frame.contentWindow.scrollY < 0.25 * window.innerHeight; } catch { return false; } }
  const r = hero?.getBoundingClientRect();
  return !!r && r.bottom > 0.5 * r.height;
}
const inSight = (e) => { const r = e.getBoundingClientRect(); return (Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0)) / Math.min(r.height, window.innerHeight); };

// ---------- Moves ----------

/** Going back while a project is still on its way calls that off: one move at a time, so it would wait for a page nobody wants. */
let callOff = () => {};

/** link: what was clicked, if it shows the project's picture (a card, the next project's banner): it opens into the page. */
function openProject(href, { push = true, link = null } = {}) {
  return exclusive(async () => {
    if (!href || !isSameOrigin(href)) return;
    let off = false;
    const calledOff = new Promise((r) => { callOff = () => { off = true; r('called off'); }; });
    const project = projectFor(href);
    const standalone = project?.key === 'nexus';
    const path = resolvePath(standalone ? new URL(NEXUS_ENTRY, document.baseURI).href : href);
    // The address bar shows "/nexus" (no slash, no file), so the home page's relative URLs keep resolving.
    const barHref = standalone ? path.replace(/\/index\.html(?=$|[?#])/, '') : path;
    const fromHome = !isOverlayOpen();

    if (fromHome) homeScroll = getHomeScroll();
    if (push && fromHome) {
      if (!homeUrl) homeUrl = window.location.href;
      const base = history.state && typeof history.state === 'object' ? history.state : {};
      history.replaceState({ ...base, homeScroll }, '', window.location.href);
      history.pushState({ __project: true, href: path, homeScroll }, '', barHref);
    } else {
      history.replaceState({ __project: true, href: path, homeScroll }, '', barHref);
    }

    window.__navLock = true;
    shown?.bar?.hide();
    if (fromHome) lockHome();
    // The cursor may be magnetically locked to something that's about to go.
    window.__cursorApi?.forceUnlock?.();

    if (standalone && warm && warm.path !== path) coolDown();
    const page = (standalone && warm?.page) || newPage(), from = link?.isConnected && inSight(link) > 0.1 ? link : null;
    const giveUp = () => { window.location.href = path; };
    let doc = null, coming = null, frameReady = null;
    // (Nexus: started on the way there, it would hold that up for a moment, so that waits; but not if its files are still to come.)
    if (standalone) { if (warm?.path === path) frameReady = warm.ready; else if (!ahead.get(path)?.here) frameReady = loadFrame(path, page); } else {
      coming = fetchProjectDoc(path, () => !off).catch(() => null);
      doc = await Promise.race([coming, after(50)]);
      if (doc && !doc.querySelector('.project-details-hero')) doc = null;
      fill(page, doc ? partsOf(doc) : skeletonPage(project?.key, from));
    }

    const flight = createFlight({ link: from, hero: page.hero, key: project?.key });
    if (!standalone) page.el.classList.add('is-next');
    await flight.ready();
    // (Its headline comes in on the way.)
    if (standalone) (ahead.get(path)?.doc || fetchDoc(path, { cache: 'default' })).then((d) => flight.headline(d)).catch(() => {});
    // The strips change on the way: the old page's go as it does, the new one's draw in once it is dark and are there as the picture
    // lands. (Nexus has its own, which come out from under its red as it is scrolled.)
    setRailContext(standalone ? null : scrollerContext(page.el, `${project ? project.name : 'Project'} · ${project ? project.kind : 'Project'}`, doc ? projectItems(page.el) : []), { delay: 160, over: true });
    await flight.go({
      covered() {
        if (fromHome) window.__music?.pauseForProject();
        openKey = project ? project.key : null;
        if (fromHome) cameBy = openKey;
        showPage(page);
        setOverlayOpen(true);
        if (standalone) return;
        page.el.classList.add('is-landing'); // (its banner is still on the stage)
        arrive(page, true);
        window.__navLock = false;
      },
    });

    if (standalone) {
      warm = null;
      if (!frameReady && !off) frameReady = loadFrame(path, page); // (until it is there, its red, its headline and the picture of its demo stand here)
      const late = setTimeout(() => flight.wait(), 500);
      const came = await Promise.race([calledOff, ...(off ? [] : [frameReady])]);
      clearTimeout(late);
      if (came === 'called off') { page.flight = flight; return; } // (closeToHome takes it from there)
      if (!came) { giveUp(); return; }
      try { if (page.frame.contentDocument?.title) document.title = page.frame.contentDocument.title; } catch {}
      page.el.dataset.href = path;
      page.el.classList.remove('is-arriving'); // (the frame shows)
      flight.letThrough(page.frame.contentWindow);
      coverDemo(page.frame, flight.ctx.shot?.src);
      headlineThere(page.frame);
      window.__navLock = false;
      try { page.frame.focus(); } catch {} // keyboard scrolling works straight away
      await flight.leave(0.25);
      page.bar = scrollbarOver(page.frame);
      hideHome(page);
      // (It builds the rest of its demos now: that would have held the way there up.)
      page.frame.contentWindow?.postMessage({ type: 'portfolio:shown' }, window.location.origin);
      return;
    }
    page.el.classList.remove('is-landing');
    await flight.leave();
    settleRail();
    hideHome(page);
    glowIn(page);
    if (doc) { finish(page, doc, path, project); return; }
    // Its skeleton shows: the page itself, as soon as it is there.
    const slow = setTimeout(() => page.main.classList.add('is-slow'), 5000);
    doc = await Promise.race([coming, calledOff]);
    clearTimeout(slow);
    if (doc === 'called off') return;
    if (!doc || !doc.querySelector('.project-details-hero')) { giveUp(); return; }
    if (shown !== page) return;
    const parts = partsOf(doc);
    page.main.replaceWith(parts.main);
    page.main = parts.main;
    page.hero.after(parts.hero); // (over the known banner once its own pictures are in)
    parts.hero.classList.add('is-behind');
    const known = page.hero;
    page.hero = parts.hero;
    bannerIn(parts.hero).then(() => { parts.hero.classList.remove('is-behind'); known.remove(); });
    arrive(page, false, true);
    finish(page, doc, path, project);
  });
}

function closeToHome() {
  callOff();
  return exclusive(async () => {
    if (!isOverlayOpen() || !shown) return;
    window.__navLock = true;
    shown.bar?.hide();
    window.__cursorApi?.forceUnlock?.();
    // Back into its card. After "Next Up" that is another one than we came by, further along: the home page goes there meanwhile.
    const page = shown, link = cardOf(openKey), was = getHomeScroll();
    let y = was, place = 0;
    if (link && openKey !== cameBy) {
      const r = link.getBoundingClientRect(), top = docOffsetTop(link), ss = window.smoothScroll, most = ss && !ss.isTouchDevice && ss.maxScroll ? ss.maxScroll() : document.documentElement.scrollHeight - window.innerHeight;
      if (top < was || top + r.height > was + window.innerHeight) y = Math.max(0, Math.min(most, top - (window.innerHeight - r.height) / 2));
      place = top - y - r.top;
    }
    const home = () => {
      document.body.classList.remove('standalone-open');
      document.title = HOME_TITLE;
      setOverlayOpen(false);
      homeScroll = y;
      unlockHome(y);
      // (The cards' reveals follow the scroll a little behind it: here they are where the page is.)
      ScrollTrigger.update();
      for (const t of ScrollTrigger.getAll()) { const behind = t.getTween?.(); if (behind && typeof behind.progress === 'function') behind.progress(1); }
      setRailContext(homeRailContext(), { delay: 100, over: true }); // (as the home page comes up)
    };
    shown = null;
    setRailContext(null);
    if (page.flight) {
      await page.flight.undo({ covered() { removePage(page); home(); } });
    } else if (link && bannerInSight(page)) {
      const flight = createFlight({ link, hero: page.hero, key: openKey, back: true, soft: FILMED, place });
      if (page.frame) flight.headline(page.frame.contentDocument, { still: true, scrolled: page.frame.contentWindow.scrollY });
      await flight.ready();
      page.el.classList.add('is-leaving'); // (it stays over the home page until it is dark)
      await flight.go({ covered: () => removePage(page), under: home });
      await flight.leave(0);
    } else {
      // Scrolled down, there is no banner on the screen to go back with: the page dips into the dark, and its card comes out of it.
      page.el.classList.add('is-leaving');
      await dip({ under: home, gone: () => removePage(page), soft: FILMED });
    }
    window.__navLock = false;
    window.__cursorApi?.ensureVisible?.();
    openKey = null;
    settleRail();
    window.__music?.resumeAfterProject();
  });
}

/**
 * "All projects": close straight away, whatever the history holds. When the project was opened from this
 * page, also step history back over its entry so Back/Forward stay in step, but don't wait on that
 * popstate to close (it can be late, or land elsewhere if something else added an entry).
 */
function goHome() {
  if (!isOverlayOpen()) return;
  closeToHome();
  if (history.state && history.state.__project && homeUrl) {
    ownBack = true;
    clearTimeout(ownBackTimer);
    ownBackTimer = setTimeout(() => {
      // No popstate came: put the home address back in place of the project's.
      if (ownBack) { ownBack = false; showHomeUrl(); }
    }, 1500);
    history.back();
    return;
  }
  showHomeUrl();
}

function showHomeUrl() {
  const base = history.state && typeof history.state === 'object' ? history.state : {};
  history.replaceState({ ...base, __project: false, homeScroll }, '', homeUrl || './');
}

// ---------- Arriving from a project page opened directly (#project=key) ----------

function scrollHomeToProject(key) {
  const project = PROJECTS.find((p) => p.key === key);
  if (!project) return;
  // The intro holds the page at the top and cancels its camera zoom if the page scrolls, so wait for it.
  if (!window.__startupDone) {
    window.addEventListener('portfolio:startup-done', () => scrollHomeToProject(key), { once: true });
    return;
  }
  const attempt = (tries = 120) => {
    const ss = window.smoothScroll;
    // Built pages rewrite the links (e.g. to /project-details-axis.html), so match by project, not by text.
    const link = [...document.querySelectorAll('a.work-card-link')].find((a) => projectFor(a.getAttribute('href')) === project);
    if (!link || !ss || (!ss.isTouchDevice && !ss.content)) {
      if (tries > 0) requestAnimationFrame(() => attempt(tries - 1));
      return;
    }
    let top = 0;
    for (let n = link; n; n = n.offsetParent) top += n.offsetTop || 0;
    const target = Math.max(0, top - Math.round(window.innerHeight * 0.12));
    if (ss.isTouchDevice && typeof ss.animateScrollTo === 'function') ss.animateScrollTo(target, 900);
    else if (typeof ss.scrollTo === 'function') ss.scrollTo(target, 900);
    else window.scrollTo(0, target);
  };
  attempt();
}

// ---------- Wiring ----------

function init() {
  homeUrl = window.location.href.replace(/#.*$/, '');

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = e.target;
    if (!target || !target.closest) return;

    if (isOverlayOpen() && target.closest('[data-all-projects], .pd-back-button')) {
      e.preventDefault();
      e.stopPropagation();
      goHome();
      return;
    }

    const a = target.closest('a[href]');
    if (!a || a.target === '_blank') return;
    const href = a.getAttribute('href');
    if (!isSameOrigin(href) || !projectFor(href)) return;
    e.preventDefault();
    e.stopPropagation();
    if (window.__navLock) return; // (on the way already)
    openProject(href, { push: !isOverlayOpen(), link: a.matches('.work-card-link, .pj-next') ? a : null }).catch((err) => {
      console.warn('Failed to open project:', err);
      window.location.href = href;
    });
  }, true);

  // On its way to being opened: fetch it now.
  const onIntent = (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (a && a.target !== '_blank') fetchAhead(a.getAttribute('href'));
  };
  if (FILMED) {
    // (The cards are links as wide as the screen: most touches on them are the page being scrolled. A finger that stays put is a tap.)
    let tap = 0;
    document.addEventListener('pointerdown', (e) => { clearTimeout(tap); tap = setTimeout(() => onIntent(e), 80); }, { passive: true });
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => clearTimeout(tap), { passive: true });
    document.addEventListener('focusin', onIntent, { passive: true });
  } else {
    for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, onIntent, { passive: true });
    // (Resting on the card: the page stands still under the cursor too. As it scrolls, the card passes under a cursor that nobody moved, and starting the
    // article then held the first scroll for 70 to 120 ms.)
    let resting = 0, stood = 0;
    const rests = () => {
      const y = window.smoothScroll?.scrollCurrent ?? window.scrollY, still = Math.abs(y - stood) < 0.5;
      stood = y;
      if (still) warmUp(resolvePath(new URL(NEXUS_ENTRY, document.baseURI).href)); else resting = setTimeout(rests, 400);
    };
    cardOf('nexus')?.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { stood = NaN; resting = setTimeout(rests, 50); } });
    cardOf('nexus')?.addEventListener('pointerleave', () => clearTimeout(resting));
  }

  // (After the home page's own files, and not while it opens.)
  const opened = new Promise((r) => { if (window.__startupDone) r(); else window.addEventListener('portfolio:startup-done', r, { once: true }); });
  Promise.all([picturesWanted, opened]).then(fetchAsTheyComeNear);

  // From inside the Nexus frame: "All projects" and "Next Up".
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || !e.data || !isOverlayOpen()) return;
    if (e.data.type === 'portfolio:close') goHome();
    if (e.data.type === 'portfolio:open' && typeof e.data.href === 'string') {
      const project = PROJECTS.find((p) => p.key === e.data.key) || projectFor(e.data.href);
      if (project) openProject(project.href, { push: false });
    }
  });

  window.addEventListener('popstate', (e) => {
    const state = e.state;
    if (ownBack) {
      // "All projects" already closed the project; this is its history step arriving.
      ownBack = false;
      clearTimeout(ownBackTimer);
      if (state && state.__project) showHomeUrl();
      return;
    }
    if (state && state.__project && state.href) {
      if (typeof state.homeScroll === 'number' && !isOverlayOpen()) homeScroll = state.homeScroll;
      openProject(state.href, { push: false, link: isOverlayOpen() ? null : cardOf(projectFor(state.href)?.key) });
      return;
    }
    closeToHome();
  });

  // Coming back from a directly opened project page: scroll to its card, then tidy the URL.
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
  const key = params.get('project') || hashParams.get('project');
  if (key) {
    scrollHomeToProject(key);
    history.replaceState(history.state, document.title, window.location.pathname);
    homeUrl = window.location.href;
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
