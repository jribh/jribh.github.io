// The pictures of a project page, over the home page (projectRouter.js) or opened directly (projectPage.js): the banner first, then the
// rest from the top down, each in the room its size keeps for it (width and height in the markup) and fading in if it comes late.
const shows = (img) => img.getClientRects().length > 0;
const there = (img) => img.complete && img.naturalWidth > 0;
/** Resolves when a picture is in and ready to be painted, or won't come. */
export const arrived = (img) => (img.complete ? Promise.resolve() : new Promise((done) => { for (const type of ['load', 'error']) img.addEventListener(type, done, { once: true }); }))
  .then(() => (there(img) && img.decode ? img.decode().catch(() => {}) : null));

/** The same, but no longer than this: on a poor line a request can stall for good, and what comes after it mustn't wait for that. */
const PATIENCE = 8000; // ms
const arrivedOrNot = (img) => Promise.race([arrived(img), new Promise((done) => setTimeout(done, PATIENCE))]);

/** Resolves when all of the banner that shows is in. */
export const bannerIn = (hero) => Promise.all([...hero.querySelectorAll('img')].filter(shows).map(arrivedOrNot));

/** Whatever isn't in yet fades in as it comes. */
export function fadeAsTheyCome(root) {
  root.querySelectorAll('.project-details-hero img, .pd-project-image').forEach((img) => {
    if (there(img)) return;
    img.classList.add('is-coming');
    arrived(img).then(() => { img.classList.remove('is-coming'); img.classList.add('has-come'); });
  });
}

/** The pictures further down, three at a time from the top, without waiting for the scroll to reach them. All at once, as they were, they
 *  took the line from the banner. (With data saving on they wait for the scroll: loading="lazy".) */
export function loadInOrder(root) {
  if (navigator.connection?.saveData) return Promise.resolve();
  const rest = [...root.querySelectorAll('img[loading="lazy"]')].filter(shows);
  const next = async () => {
    const img = rest.shift();
    if (!img || !img.isConnected) return;
    img.loading = 'eager';
    await arrivedOrNot(img);
    await next();
  };
  return Promise.all([next(), next(), next()]);
}
