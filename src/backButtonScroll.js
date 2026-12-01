// Phones: the blur band behind "All projects" (styles.css, .pj-btn::before/::after) shows only once the page
// has scrolled, so it never darkens a project's hero image at the top.
// A project scrolls the window when opened directly, or the overlay when opened from the home page.
const THRESHOLD = 8;

function onScroll(e) {
  const t = e.target;
  const inOverlay = t instanceof Element;
  const y = inOverlay ? t.scrollTop : window.scrollY;
  const buttons = inOverlay
    ? t.querySelectorAll('.project-details-content .pj-btn')
    : document.querySelectorAll('.project-details-content .pj-btn');
  buttons.forEach((b) => {
    // Window scroll on the home page must not touch a project open in the overlay.
    if (!inOverlay && b.closest('.project-overlay')) return;
    b.classList.toggle('pj-btn--scrolled', y > THRESHOLD);
  });
}

// Scroll events don't bubble; capturing on the document sees the window's and the overlay's.
document.addEventListener('scroll', onScroll, { capture: true, passive: true });
