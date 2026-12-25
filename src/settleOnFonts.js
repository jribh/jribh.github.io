import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

/** Two of the fonts are asked for once the head is in (html.head-first, styles.css). Text set in them takes another size as they
 *  come, so where things happen on the page is measured again. */
export function settleOnFonts() {
  if (!document.fonts) return;
  requestAnimationFrame(() => document.fonts.ready.then(() => ScrollTrigger.refresh()));
}
