// Where the page goes once someone has asked for Contact (the navigation, "Contact me", the strip's last dot).
import { docOffsetTop } from './sideRail.js';
import { IS_PHONE, IS_TABLET, STAGE } from './layout.js';

const LEAST = 24;           // px kept free above LET'S TALK, and below the send button
const EDGE = [44, 64];      // phones: px above the form, whose first line would else be in the fade at the top of the screen

/**
 * The scroll position. With the section's top at the top of the screen, as it was, the form stood too low: on a laptop its send
 * button was behind the navigation. So all of it, from LET'S TALK to the button, stands in the middle of what the navigation leaves
 * free, or where the section has it if that is higher. On phones LET'S TALK and the head have a screen of their own and the form
 * comes after it: the page goes on to the form, with the address above it if there is room.
 */
export function contactTop() {
  const section = document.getElementById('contact'), top = docOffsetTop(section);
  const send = section.querySelector('.contact-form-submit');
  if (!send || (IS_TABLET && STAGE.matches)) return top; // (portrait tablets: the head's own screen)
  const bar = document.querySelector('.navbar')?.getBoundingClientRect();
  const free = bar && bar.height > 0 && bar.top > window.innerHeight / 2 ? bar.top : window.innerHeight;
  const topOf = (s) => docOffsetTop(section.querySelector(s)), end = docOffsetTop(send) + send.offsetHeight;
  if (IS_PHONE) {
    const email = topOf('.contact-email-wrapper'), from = free - (end - email) >= EDGE[1] ? email : topOf('.contact-form');
    return Math.round(from - Math.max(EDGE[0], Math.min(EDGE[1], free - (end - from) - LEAST / 2)));
  }
  const from = topOf('.contact-heading-wrapper');
  return Math.round(from - Math.min(from - top, Math.max(LEAST, (free - (end - from)) / 2)));
}
