import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

let tell;
/** Resolves when the page's pictures may be fetched (what is only made then waits for it: workCardArt.js). */
export const picturesWanted = new Promise((r) => { tell = r; });

let set = false;
/**
 * The page as it will be: its last two fonts, where things happen on it measured again after them, and what is only made then. All of it
 * moves the page about, so it is done as the page opens, also where the pictures have to wait (phones on a slow line: scene.js lineFree).
 * Done with them, it came in the middle of a first scroll.
 */
export function setPage() {
  if (set) return;
  set = true;
  document.documentElement.classList.remove('head-first'); // (styles.css)
  tell();
  // Text set in those fonts takes another size as they come.
  if (document.fonts) requestAnimationFrame(() => document.fonts.ready.then(() => ScrollTrigger.refresh()));
}

/**
 * All the scene needs is in: the pictures further down the page may have the line now, all of them, so that none is still on its
 * way when it scrolls in. Asked for together with the head (5 MB to its 1.4), they held the opening up by seconds.
 * between: what has the line after the cards and before the cats (light mode's head: main.js); it says when it is through.
 */
export function fetchPictures(between = async () => {}) {
  setPage();
  document.documentElement.classList.remove('pictures-later'); // (the cards' backgrounds: styles.css)
  // The cards' before the cats', which come after them, and those two at a time: all at once, on a slow line the cards stood empty while
  // two megabytes of cats came in, and so did a project that was opened. (While one opens, no more are asked for.)
  const all = [...document.querySelectorAll('#content img[loading="lazy"]')], cats = all.filter((img) => img.matches('.big-cat-image'));
  all.forEach((img) => { if (!cats.includes(img)) img.loading = 'eager'; });
  const cards = [...document.querySelectorAll('.work-card-background, .work-card-mobile-banner')].filter((e) => e.getClientRects().length).map((e) => /url\("?([^")]+)"?\)/.exec(getComputedStyle(e).backgroundImage)?.[1]).filter(Boolean);
  const come = cards.map((src) => new Promise((done) => { const i = new Image(); i.onload = i.onerror = done; i.src = src; })), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let opening = 0;
  window.addEventListener('portfolio:project-overlay', (e) => { opening = e.detail?.open ? performance.now() + 4000 : 0; });
  const next = async () => {
    while (performance.now() < opening) await wait(300);
    const img = cats.shift();
    if (!img) return;
    img.loading = 'eager';
    if (!img.complete) await Promise.race([new Promise((done) => { for (const type of ['load', 'error']) img.addEventListener(type, done, { once: true }); }), wait(20000)]);
    await next();
  };
  Promise.race([Promise.all(come), wait(15000)]).then(async () => {
    while (performance.now() < opening) await wait(300);
    await Promise.race([between(), wait(20000)]);
    next(); next();
  });
}
