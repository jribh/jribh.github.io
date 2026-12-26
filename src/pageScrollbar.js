// A scrollbar that lies over the page, as the home page's does (smoothScroll.js), and takes none of its width. A project's page had the
// browser's own, 22px at its side: the banner a card opened into was that much narrower than the card's page, and Nexus's headline went
// 12px aside as the article came. Only with a mouse; touch screens show their own, over the page as well.
const WITH_MOUSE = matchMedia('(hover: hover), (pointer: fine)');

/** For what scrolls: an element, or a frame's page. Returns { hide(), destroy() }. */
export function scrollbarOver(scroller) {
  if (!WITH_MOUSE.matches) return { hide() {}, destroy() {} };
  const win = scroller.contentWindow, el = win ? win.document.scrollingElement : scroller, heard = win || scroller;
  const bar = document.createElement('div'), length = document.createElement('div');
  bar.className = `page-scrollbar${win ? ' page-scrollbar--ink' : ''}`;
  bar.setAttribute('aria-hidden', 'true');
  bar.tabIndex = -1;
  bar.appendChild(length);
  document.body.appendChild(bar);

  let put = 0; // where it was last put to follow the page: anything else is a hand on it
  const follow = () => { bar.scrollTop = el.scrollTop; put = bar.scrollTop; };
  const measure = () => { length.style.height = `${el.scrollHeight}px`; follow(); };
  const dragged = () => { if (Math.abs(bar.scrollTop - put) > 1) { put = bar.scrollTop; el.scrollTop = put; } };
  // (The wheel over it is the page's, with the page's own glide: scrollFeel.js.)
  const wheel = (e) => {
    e.preventDefault();
    const { deltaX, deltaY, deltaMode, ctrlKey } = e, passed = (win ? win.document.documentElement : el).dispatchEvent(new (win || window).WheelEvent('wheel', { deltaX, deltaY, deltaMode, ctrlKey, bubbles: true, cancelable: true }));
    if (passed) el.scrollTop += deltaY;
  };
  heard.addEventListener('scroll', follow, { passive: true });
  bar.addEventListener('scroll', dragged, { passive: true });
  bar.addEventListener('wheel', wheel, { passive: false });
  // The page's length changes as its pictures come, and as the next project's banner is put at its end.
  const sizes = new ResizeObserver(measure), parts = new MutationObserver(() => { sizes.disconnect(); watch(); });
  const watch = () => { sizes.observe(bar); for (const e of win ? [win.document.body] : el.children) sizes.observe(e); };
  watch();
  if (!win) parts.observe(el, { childList: true });
  measure();
  requestAnimationFrame(() => bar.classList.add('is-shown'));
  return {
    hide() { bar.classList.remove('is-shown'); },
    destroy() { sizes.disconnect(); parts.disconnect(); try { heard.removeEventListener('scroll', follow); } catch {} bar.remove(); },
  };
}
