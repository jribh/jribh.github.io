import { settleOnFonts } from '../settleOnFonts.js';
// Phones: the large pictures, at a phone's size (tools/phone/pictures.mjs makes them; the cards' backgrounds are in phone.css).
import nexus from '../assets/phone/nexus-card-demo.webp';
import cat1 from '../assets/phone/big-cat-1.webp';
import cat2 from '../assets/phone/big-cat-2.webp';
import cat3 from '../assets/phone/big-cat-3.webp';
import cat4 from '../assets/phone/big-cat-4.webp';
import cat5 from '../assets/phone/big-cat-5.webp';
import cat6 from '../assets/phone/big-cat-6.webp';
import cat7 from '../assets/phone/big-cat-7.webp';
import cat8 from '../assets/phone/big-cat-8.webp';

// (Before the browser has asked for the page's own: they are loading="lazy", and far down.)
document.querySelectorAll('.work-card-nexus-demo').forEach((i) => i.removeAttribute('src')); // (the wide layout's; hidden here)
document.querySelectorAll('.work-card-nexus-mobile-demo').forEach((i) => { i.src = nexus; });
document.querySelectorAll('.big-cat-image').forEach((i, n) => { i.src = [cat1, cat2, cat3, cat4, cat5, cat6, cat7, cat8][n]; });

/** The head is in: the rest may have the line now (main.js fetchPictures). */
export function fetchPictures() {
  document.documentElement.classList.remove('head-first');
  document.querySelectorAll('#content img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
  settleOnFonts();
}
