import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

let tell;
/** Resolves when the page's pictures may be fetched (what is only made then waits for it: workCardArt.js). */
export const picturesWanted = new Promise((r) => { tell = r; });

/**
 * All the scene needs is in: the pictures further down the page may have the line now, all of them, so that none is still on its
 * way when it scrolls in. Asked for together with the head (5 MB to its 1.4), they held the opening up by seconds.
 */
export function fetchPictures() {
  document.documentElement.classList.remove('head-first'); // (the cards' backgrounds, and two of the fonts: styles.css)
  document.querySelectorAll('#content img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
  tell();
  // Text set in those fonts takes another size as they come, so where things happen on the page is measured again.
  if (document.fonts) requestAnimationFrame(() => document.fonts.ready.then(() => ScrollTrigger.refresh()));
}
