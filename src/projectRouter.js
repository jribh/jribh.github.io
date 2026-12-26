// Opens projects over the home page (and between projects) without leaving it, so the home page keeps its
// place: the same scroll position, the 3D scene and the music state are all still there on the way back.
//
// - Project pages (project-details-*.htm) are fetched and their content is placed in the overlay.
// - The Nexus case study has its own scripts and page scroll, so it runs in a full-screen frame in the overlay.
// - Every move is one pass of the blinds (pageTransition.js). While they close, the page being left can't
//   scroll; once they start opening, the destination can.
import { runPageTransition } from './pageTransition.js';
import { projectFor, PROJECTS, NEXUS_ENTRY } from './projects.js';
import { setRailContext, scrollerContext, projectItems } from './sideRail.js';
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
// Set while "All projects" steps history back itself: that popstate is bookkeeping, not a move.
let ownBack = false;
let ownBackTimer = 0;

let overlayWheel = null; // the overlay's smooth wheel scrolling (scrollFeel.js)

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

function ensureOverlay() {
  let overlay = document.getElementById('project-overlay');
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.id = 'project-overlay';
  overlay.className = 'project-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  document.body.appendChild(overlay);
  // Project pages glide under the wheel like the home page does (the Nexus frame has its own).
  overlayWheel = smoothWheel(overlay);
  return overlay;
}

function setOverlayOpen(open) {
  window.__projectOverlayOpen = open;
  document.body.classList.toggle('project-overlay-open', open);
  window.dispatchEvent(new CustomEvent('portfolio:project-overlay', { detail: { open } })); // sceneTheme.js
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
// is loading; at the latest as soon as the cursor is on its link (or a finger, or the keyboard's focus). So the blinds rarely wait.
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
  }).catch(() => { ahead.delete(path); });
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

function showProjectDoc(doc, path, project) {
  const overlay = ensureOverlay();
  overlay.textContent = '';
  document.body.classList.remove('standalone-open');

  const hero = doc.querySelector('.project-details-hero');
  const main = doc.querySelector('.project-details-content');
  const title = doc.querySelector('title')?.textContent?.trim();
  if (title) document.title = title;

  const insertedHero = hero ? document.importNode(hero, true) : null;
  const insertedMain = main ? document.importNode(main, true) : null;
  if (insertedHero) overlay.appendChild(insertedHero);
  if (insertedMain) overlay.appendChild(insertedMain);

  window.__refreshCursorTargets?.(overlay);
  overlay.dataset.href = path;
  overlayWheel?.reset();
  overlay.scrollTop = 0;

  // The banner first (the blinds wait for it), then the pictures further down, then the next project's first screen.
  fadeAsTheyCome(overlay);
  const ready = insertedHero ? bannerIn(insertedHero) : Promise.resolve();
  ready.then(() => loadInOrder(overlay)).then(() => {
    const next = insertedMain?.isConnected && insertedMain.querySelector('.pj-nav__link--next');
    if (next) fetchAhead(next.getAttribute('href'), 'low');
  });

  setRailContext(scrollerContext(overlay, `${project ? project.name : 'Project'} · ${project ? project.kind : 'Project'}`, projectItems(overlay)), { delay: 250 });
  return { hero: insertedHero, main: insertedMain, ready };
}

/** Loads the case study in a hidden frame inside the overlay; resolves when its first screen is ready to show, which it says itself
 *  (portfolio.ts): its load event comes only after every font of the article. */
function loadFrame(path, tell) {
  const overlay = ensureOverlay();
  const frame = document.createElement('iframe');
  frame.className = 'project-overlay-frame';
  frame.title = 'Case study';
  frame.style.visibility = 'hidden';
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timer); window.removeEventListener('message', heard); resolve(frame); } };
    const heard = (e) => { if (e.source === frame.contentWindow && e.data?.type === 'portfolio:ready') { tell(1); requestAnimationFrame(finish); } };
    window.addEventListener('message', heard);
    const timer = setTimeout(finish, 8000);
    frame.addEventListener('load', async () => {
      let doc = null;
      try { doc = frame.contentDocument; } catch {}
      // If the server answered with something other than the case study (e.g. the home page, which a dev
      // server started before .proxyrc.js existed returns for /nexus/), don't show it in the frame.
      if (doc && !doc.querySelector('#app')) {
        console.error(`Project router: ${path} did not return the case study. Is it built? (npm --prefix case-studies/nexus run build)`);
        frame.remove();
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', heard);
        resolve({ failed: true });
        return;
      }
      try { await doc.fonts.ready; } catch {}
      requestAnimationFrame(() => requestAnimationFrame(finish));
    }, { once: true });
    frame.src = path;
    overlay.appendChild(frame);
  });
}

function showFrame(frame, path) {
  const overlay = ensureOverlay();
  [...overlay.children].forEach((n) => { if (n !== frame) n.remove(); });
  document.body.classList.add('standalone-open');
  overlay.dataset.href = path;
  overlay.scrollTop = 0;
  try { if (frame.contentDocument?.title) document.title = frame.contentDocument.title; } catch {}
  frame.style.visibility = '';
  try { frame.focus(); } catch {} // keyboard scrolling works straight away
  setRailContext(null); // the case study draws its own strips
  return { frame };
}

// ---------- Moves ----------

function openProject(href, { push = true } = {}) {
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

    await runPageTransition({
      color: project && project.color,
      label: project && { kind: project.kind, name: project.name },
      prepare: (tell) => (standalone ? loadFrame(path, tell) : fetchProjectDoc(path)),
      swap: (payload) => {
        if (payload && payload.failed) {
          // The page that came back isn't the case study: stay where we were.
          window.__navLock = false;
          if (fromHome) {
            unlockHome(homeScroll);
            history.replaceState(history.state, '', homeUrl || './');
          }
          return null;
        }
        if (!payload) {
          // Couldn't load it here: go there.
          window.location.href = path;
          return null;
        }
        if (fromHome) window.__music?.pauseForProject();
        openKey = project ? project.key : null;
        setOverlayOpen(true);
        window.__navLock = false;
        return standalone ? showFrame(payload, path) : showProjectDoc(payload, path, project);
      },
    });
    // (It builds the rest of its demos now: that would have held the blinds up.)
    if (standalone) document.querySelector('.project-overlay-frame')?.contentWindow?.postMessage({ type: 'portfolio:shown' }, window.location.origin);
  });
}

function closeToHome() {
  return exclusive(async () => {
    if (!isOverlayOpen()) return;
    window.__navLock = true;
    window.__cursorApi?.forceUnlock?.();
    // Leaving in the colour we came in with.
    const leaving = PROJECTS.find((p) => p.key === openKey);
    await runPageTransition({
      color: leaving && leaving.color,
      prepare: () => null,
      swap: () => {
        // Remove it, not just empty it: iOS 26 Safari colours the status bar area from the topmost fixed
        // element at the top edge, and a leftover invisible overlay let the page show through there.
        document.getElementById('project-overlay')?.remove();
        document.body.classList.remove('standalone-open');
        document.title = HOME_TITLE;
        setOverlayOpen(false);
        unlockHome(typeof homeScroll === 'number' ? homeScroll : getHomeScroll());
        window.__navLock = false;
        window.__cursorApi?.ensureVisible?.();
        openKey = null;
        setRailContext(homeRailContext(), { delay: 250 });
        window.__music?.resumeAfterProject();
        return null;
      },
    });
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
    openProject(href, { push: !isOverlayOpen() }).catch((err) => {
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
  } else for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, onIntent, { passive: true });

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
      openProject(state.href, { push: false });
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
