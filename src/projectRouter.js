// Opens projects over the home page (and between projects) without leaving it, so the home page keeps its
// place: the same scroll position, the 3D scene and the music state are all still there on the way back.
//
// - Project pages (project-details-*.htm) are fetched and their content is placed in the overlay.
// - The Nexus case study has its own scripts and page scroll, so it runs in a full-screen frame in the overlay.
// - A card opens into its project's banner, and the banner closes into its card again (flight.js). The page is laid out underneath
//   meanwhile; what of it isn't there yet shows as shapes (projectSkeleton.js), so nothing ever waits for the network to start.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { watchPresses } from './cardPress.js';
import { createFlight } from './flight.js';
import { skeletonPage } from './projectSkeleton.js';
import { nextBanner } from './projectNext.js';
import { projectFor, PROJECTS, NEXUS_ENTRY } from './projects.js';
import { setRailContext, scrollerContext, projectItems, docOffsetTop } from './sideRail.js';
import { homeRailContext } from './homeRail.js';
import './backButtonScroll.js';
import { FILMED } from './layout.js';
import { smoothWheel } from './scrollFeel.js';
import { bannerIn, fadeAsTheyCome, loadInOrder } from './projectMedia.js';
import { picturesWanted } from './fetchPictures.js';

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
  page.wheel.destroy();
  page.el.remove();
}
/** It takes the place of what shows (behind the stage). */
function showPage(page) {
  if (shown !== page) removePage(shown);
  shown = page;
  page.el.id = 'project-overlay';
  page.el.classList.remove('is-waiting');
  document.body.classList.toggle('standalone-open', !!page.frame);
}

function setOverlayOpen(open) {
  window.__projectOverlayOpen = open;
  document.body.classList.toggle('project-overlay-open', open);
  window.dispatchEvent(new CustomEvent('portfolio:project-overlay', { detail: { open } })); // sceneTheme.js, fetchPictures.js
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
  if (isTouch() && Math.abs((window.scrollY || 0) - y) > 1) window.scrollTo(0, y);
}

// ---------- Building the overlay ----------

async function fetchDoc(path, options) {
  const res = await fetch(path, { cache: 'no-store', ...options });
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
  return new DOMParser().parseFromString(await res.text(), 'text/html');
}

// A project's first screen (its page, and its banner) is fetched as its card comes near, one after the other and behind whatever else
// is loading; at the latest as soon as the cursor is on its link (or a finger, or the keyboard's focus). So the skeletons are rarely seen.
const AHEAD_MS = 600000; // older than this, it is fetched again
const ahead = new Map();

function fetchProjectDoc(path) {
  const early = ahead.get(path);
  return early && performance.now() - early.at < AHEAD_MS ? early.doc.catch(() => fetchDoc(path)) : fetchDoc(path);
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
      return Promise.all(bannerUrls(d, base).map((url) => new Promise((done) => {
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
    while (waiting.length) await fetchAhead(waiting.shift(), 'low');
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
  page.heading = main.querySelector('.pd-type-h1');
  page.el.replaceChildren(...[hero, main].filter(Boolean));
  page.el.scrollTop = 0;
}
const partsOf = (doc) => ({ hero: document.importNode(doc.querySelector('.project-details-hero'), true), main: document.importNode(doc.querySelector('.project-details-content'), true) });

/** Once the page itself is in the overlay: its strips, its pictures in order, and the next project at its end. */
function finish(page, doc, path, project) {
  const title = doc.querySelector('title')?.textContent?.trim();
  if (title) document.title = title;
  page.el.dataset.href = path;
  fadeAsTheyCome(page.el);
  const next = page.main.querySelector('.pj-nav__link--next'), href = next?.getAttribute('href');
  bannerIn(page.hero).then(() => loadInOrder(page.main)).then(() => next && fetchAhead(href, 'low')).then(async () => {
    const early = next && page.el.isConnected && ahead.get(resolvePath(href)), banner = early && nextBanner(await early.doc, projectFor(href)?.key, href);
    if (!banner) return;
    next.remove();
    page.el.appendChild(banner);
    page.el.classList.add('has-next');
    window.__refreshCursorTargets?.(banner);
  }).catch(() => {});
  window.__refreshCursorTargets?.(page.el);
  setRailContext(scrollerContext(page.el, `${project ? project.name : 'Project'} · ${project ? project.kind : 'Project'}`, projectItems(page.el)), { delay: 250 });
}

/** The page's text comes in under its banner, one part just behind the other. flown: its heading is there already (flight.js).
 *  onStage: the flight's stage still lies over the banner. The page's coloured glow reaches up over that, so it waits (glowIn). */
function arrive(page, flown, onStage) {
  const { el, main } = page, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const back = main.querySelectorAll('.pd-back-button, .project-details-gradient'), glow = main.querySelectorAll('.project-details-gradient');
  // (What the first screen shows, and that in its smallest parts: a page's text is one tall piece, too large to be moved whole.)
  const parts = [], gather = (e) => {
    if ([...back].includes(e) || (flown && e === page.heading)) return;
    const r = e.getBoundingClientRect();
    if (r.top > window.innerHeight || r.height === 0) return;
    if (r.height > 0.7 * window.innerHeight && e.children.length) [...e.children].forEach(gather); else parts.push(e);
  };
  [...main.children].forEach(gather);
  if (flown) gsap.set(page.heading, { autoAlpha: 0 }); // (until the words that flew are taken away)
  if (onStage) gsap.set(glow, { autoAlpha: 0 });
  gsap.fromTo(onStage ? main.querySelectorAll('.pd-back-button') : back, { autoAlpha: 0 }, { autoAlpha: 1, duration: still ? 0.01 : 0.7, ease: 'power1.out', clearProps: 'opacity,visibility' });
  gsap.fromTo(parts, { autoAlpha: 0, y: still ? 0 : 30 }, { autoAlpha: 1, y: 0, duration: still ? 0.01 : 0.95, ease: 'expo.out', stagger: 0.07, clearProps: 'opacity,visibility,transform' });
  el.classList.remove('is-arriving');
}
const glowIn = (page) => gsap.to(page.main.querySelectorAll('.project-details-gradient'), { autoAlpha: 1, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : 0.9, ease: 'power1.inOut', clearProps: 'opacity,visibility' });


/** Loads the case study into its page's frame; resolves when its first screen is ready to show, which it says itself (portfolio.ts): its
 *  load event comes only after every font of the article. False if what came isn't the case study. */
function loadFrame(path, page) {
  const frame = document.createElement('iframe');
  frame.className = 'project-overlay-frame';
  frame.title = 'Case study';
  page.frame = frame;
  return new Promise((resolve) => {
    let done = false;
    const say = (ok) => { if (done) return; done = true; clearTimeout(timer); window.removeEventListener('message', heard); resolve(ok); };
    const heard = (e) => { if (e.source === frame.contentWindow && e.data?.type === 'portfolio:ready') requestAnimationFrame(() => say(true)); };
    window.addEventListener('message', heard);
    const timer = setTimeout(() => say(true), 12000);
    frame.addEventListener('load', async () => {
      let doc = null;
      try { doc = frame.contentDocument; } catch {}
      // If the server answered with something other than the case study (e.g. the home page, which a dev
      // server started before .proxyrc.js existed returns for /nexus/), don't show it in the frame.
      if (doc && !doc.querySelector('#app')) {
        console.error(`Project router: ${path} did not return the case study. Is it built? (npm --prefix case-studies/nexus run build)`);
        say(false);
        return;
      }
      try { await doc.fonts.ready; } catch {}
      requestAnimationFrame(() => requestAnimationFrame(() => say(true)));
    }, { once: true });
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

/** Where the working demo stands in the article's first screen, on this one; null if it can't be told (or the article has moved on). */
function demoBox(frame) {
  try {
    const demo = frame.contentDocument.querySelector('[data-demo="HeroDemo"]'), r = demo.getBoundingClientRect(), f = frame.getBoundingClientRect();
    return r.width > 0 && frame.contentWindow.scrollY < 0.5 * window.innerHeight ? { x: f.left + r.left, y: f.top + r.top, w: r.width } : null;
  } catch { return null; }
}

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

/** The article's own first words come in as the red that carried the card clears. */
function arriveInFrame(frame) {
  try {
    const parts = [...frame.contentDocument.querySelectorAll('.hero-inner > *:not(.hero-frame), .hero-title > span, .back-link, [data-back]')].filter((e) => !e.matches('.hero-title'));
    gsap.fromTo(parts, { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out', stagger: 0.05, clearProps: 'opacity,transform' });
  } catch {}
}

/** The home page's card of a project. */
const cardOf = (key) => [...document.querySelectorAll('#content a.work-card-link')].find((a) => projectFor(a.getAttribute('href'))?.key === key) || null;
const inSight = (e) => { const r = e.getBoundingClientRect(); return (Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0)) / Math.min(r.height, window.innerHeight); };

// ---------- Moves ----------

/** link: what was clicked, if it shows the project's picture (a card, the next project's banner): it opens into the page. */
function openProject(href, { push = true, link = null } = {}) {
  return exclusive(async () => {
    if (!href || !isSameOrigin(href)) return;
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
    if (fromHome) lockHome();
    // The cursor may be magnetically locked to something that's about to go.
    window.__cursorApi?.forceUnlock?.();

    if (standalone && warm && warm.path !== path) coolDown();
    const page = (standalone && warm?.page) || newPage(), from = link?.isConnected && inSight(link) > 0.1 ? link : null;
    const giveUp = () => { window.location.href = path; };
    let doc = null, coming = null, frameReady = null;
    // (Nexus: started on the way there, it would hold that up for a moment, so that waits; but not if its files are still to come.)
    if (standalone) { if (warm?.path === path) frameReady = warm.ready; else if (!ahead.get(path)?.here) frameReady = loadFrame(path, page); } else {
      coming = fetchProjectDoc(path).catch(() => null);
      doc = await Promise.race([coming, after(50)]);
      if (doc && !doc.querySelector('.project-details-hero')) doc = null;
      fill(page, doc ? partsOf(doc) : skeletonPage(project?.key, from));
    }

    const flight = createFlight({ link: from, hero: page.hero, heading: page.heading, key: project?.key });
    let framed = false;
    if (standalone) flight.ctx.demo = () => (framed ? demoBox(page.frame) : null);
    frameReady?.then((ok) => { framed = ok; });
    await flight.ready();
    await flight.go(1, {
      covered() {
        if (fromHome) window.__music?.pauseForProject();
        openKey = project ? project.key : null;
        if (fromHome) cameBy = openKey;
        showPage(page);
        setOverlayOpen(true);
        setRailContext(null);
      },
      landing() {
        if (standalone) return;
        page.el.classList.add('is-landing'); // (its banner is still on the stage)
        arrive(page, flight.flown, true);
        window.__navLock = false;
      },
    });

    if (standalone) {
      warm = null;
      if (!frameReady) { frameReady = loadFrame(path, page); frameReady.then((ok) => { framed = ok; }); }
      const ok = await Promise.race([frameReady, after(450)]);
      if (ok === undefined) flight.wait();
      if (!(await frameReady)) { giveUp(); return; }
      await flight.settle?.();
      try { if (page.frame.contentDocument?.title) document.title = page.frame.contentDocument.title; } catch {}
      page.el.dataset.href = path;
      page.el.classList.remove('is-arriving'); // (the frame shows)
      flight.letThrough(page.frame.contentWindow);
      coverDemo(page.frame, flight.ctx.shot?.src);
      arriveInFrame(page.frame);
      window.__navLock = false;
      try { page.frame.focus(); } catch {} // keyboard scrolling works straight away
      await flight.leave(0.45);
      // (It builds the rest of its demos now: that would have held the way there up.)
      page.frame.contentWindow?.postMessage({ type: 'portfolio:shown' }, window.location.origin);
      return;
    }
    if (flight.flown) gsap.set(page.heading, { clearProps: 'opacity,visibility' });
    page.el.classList.remove('is-landing');
    await flight.leave();
    glowIn(page);
    if (doc) { finish(page, doc, path, project); return; }
    // Its skeleton shows: the page itself, as soon as it is there.
    doc = await coming;
    if (!doc || !doc.querySelector('.project-details-hero')) { giveUp(); return; }
    if (shown !== page) return;
    const parts = partsOf(doc);
    page.main.replaceWith(parts.main);
    page.main = parts.main;
    page.heading = parts.main.querySelector('.pd-type-h1');
    page.hero.after(parts.hero); // (over the known banner once its own pictures are in)
    parts.hero.classList.add('is-behind');
    const known = page.hero;
    page.hero = parts.hero;
    bannerIn(parts.hero).then(() => { parts.hero.classList.remove('is-behind'); known.remove(); });
    arrive(page, true);
    gsap.set(page.heading, { clearProps: 'opacity,visibility' });
    finish(page, doc, path, project);
  });
}

function closeToHome() {
  return exclusive(async () => {
    if (!isOverlayOpen() || !shown) return;
    window.__navLock = true;
    window.__cursorApi?.forceUnlock?.();
    // Back into its card. After "Next project" that is another one than we came by, further along: the home page goes there meanwhile.
    const page = shown, link = cardOf(openKey), was = getHomeScroll();
    let y = was, place = 0;
    if (link && openKey !== cameBy) {
      const r = link.getBoundingClientRect(), top = docOffsetTop(link), ss = window.smoothScroll, most = ss && !ss.isTouchDevice && ss.maxScroll ? ss.maxScroll() : document.documentElement.scrollHeight - window.innerHeight;
      if (top < was || top + r.height > was + window.innerHeight) y = Math.max(0, Math.min(most, top - (window.innerHeight - r.height) / 2));
      place = top - y - r.top;
    }
    const heading = page.heading, seen = heading && heading.getBoundingClientRect().top > 0 && heading.getBoundingClientRect().bottom < window.innerHeight;
    const flight = createFlight({ link, hero: page.hero, heading: seen ? heading : null, key: openKey, place });
    if (page.frame) flight.ctx.demo = () => demoBox(page.frame);
    await flight.ready();
    await flight.go(-1, {
      covered() {
        removePage(shown);
        shown = null;
        document.body.classList.remove('standalone-open');
        document.title = HOME_TITLE;
        setOverlayOpen(false);
        homeScroll = y;
        unlockHome(y);
        // (The cards' reveals follow the scroll a little behind it: here they are where the page is.)
        ScrollTrigger.update();
        for (const t of ScrollTrigger.getAll()) { const behind = t.getTween?.(); if (behind && typeof behind.progress === 'function') behind.progress(1); }
      },
    });
    await flight.leave(0);
    window.__navLock = false;
    window.__cursorApi?.ensureVisible?.();
    openKey = null;
    setRailContext(homeRailContext(), { delay: 150 });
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
  watchPresses();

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
    let resting = 0;
    cardOf('nexus')?.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') resting = setTimeout(warmUp, 160, resolvePath(new URL(NEXUS_ENTRY, document.baseURI).href)); });
    cardOf('nexus')?.addEventListener('pointerleave', () => clearTimeout(resting));
  }

  // (After the home page's own files, and not while it opens.)
  const opened = new Promise((r) => { if (window.__startupDone) r(); else window.addEventListener('portfolio:startup-done', r, { once: true }); });
  Promise.all([picturesWanted, opened]).then(fetchAsTheyComeNear);

  // From inside the Nexus frame: "All projects" and "Next project".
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
