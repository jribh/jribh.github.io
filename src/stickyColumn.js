/**
 * Custom Sticky Column Handler for Smooth Scroll
 * Implements sticky behavior for enterprise-left column
 * since position: sticky doesn't work with transform-based scrolling
 */

// How far below the middle of its line a font's baseline is, in em (Outfit: 1em above the baseline, 0.26em below).
const BASELINE = (1 - 0.26) / 2;

/** The baseline of an element of one line, from the top of `section`, without any transforms. */
function baselineIn(section, el) {
  let y = el.offsetHeight / 2 + BASELINE * parseFloat(getComputedStyle(el).fontSize);
  for (let n = el; n && n !== section; n = n.offsetParent) y += n.offsetTop;
  return y;
}

class StickyColumn {
  constructor() {
    this.stickyElement = null;
    this.stickyParent = null;
    this.isActive = false;
    this.topOffset = 0;
    this.init();
  }

  init() {
    // Wait for DOM and smooth scroll to be ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.setup());
    } else {
      // Small delay to ensure smooth scroll is initialized
      setTimeout(() => this.setup(), 100);
    }
  }

  setup() {
    this.stickyElement = document.querySelector('.enterprise-left');
    if (!this.stickyElement) {
      console.warn('Sticky element (.enterprise-left) not found');
      return;
    }

    // Find the parent section
    this.stickyParent = this.stickyElement.closest('.content-section');
    if (!this.stickyParent) {
      console.warn('Parent section not found');
      return;
    }

    // Check if touch device or mobile screen size
    const isTouchDevice = ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    const isMobile = window.innerWidth <= 1024;
    
    // Disable sticky on touch devices or mobile screens
    if (isTouchDevice || isMobile) {
      console.log('Touch device or mobile detected - sticky column disabled');
      return;
    }

    this.topOffset = window.innerHeight * 0.01; // 4.5vh - closer to top

    // Remove CSS sticky positioning since we're handling it manually
    this.stickyElement.style.position = 'relative';
    this.stickyElement.style.top = '0';

    // Start monitoring
    this.start();
  }

  // How far the column may travel down its section: until its buttons stand on the baseline of the copy's last line.
  // Measured, as the section's paddings differ from one window size to the next.
  measureTravel() {
    const section = this.stickyParent;
    const label = this.stickyElement.querySelector('.btn-link__label');
    // The words are there soon after loading (textReveal.js). The ornament after them can wrap to a line of its own.
    const words = section.querySelectorAll('.enterprise-right .text-reveal-word');
    let last = words.length - 1;
    while (last > 0 && !words[last].textContent.trim()) last--;
    const travel = label && last >= 0
      ? baselineIn(section, words[last]) - baselineIn(section, label)
      : section.offsetHeight - this.stickyElement.offsetHeight;
    return Math.max(0, Math.round(travel));
  }

  // y: the exact (rounded) offset the smooth scroll just gave the page. smoothScroll.js calls this in the
  // same frame, right after moving the page, so the column can't lag a frame behind it and jitter.
  updatePosition(y) {
    if (!this.isActive || !this.stickyElement || !this.stickyParent || !window.smoothScroll) return;

    const scrollY = typeof y === 'number' ? y : Math.round(window.smoothScroll.scrollCurrent * 100) / 100;
    
    // Section boundaries, read from layout at most every 500 ms (and at once on a resize): this runs twice a
    // frame, and reading offsetTop after the frame's style writes made the browser lay the page out again.
    const now = performance.now();
    const m = this._m;
    if (!m || now - m.at > 500 || m.w !== window.innerWidth || m.h !== window.innerHeight) {
      this._m = {
        at: now, w: window.innerWidth, h: window.innerHeight,
        top: this.stickyParent.offsetTop,
        travel: this.measureTravel(),
      };
    }
    const sectionTop = this._m.top;
    const travel = this._m.travel;
    
    // When to start sticking (section enters viewport)
    const stickStart = sectionTop - this.topOffset;
    
    // When to stop sticking (the buttons are in line with the last line of the copy beside them)
    const stickEnd = stickStart + travel;
    
    let transform, willChange;
    if (scrollY >= stickStart && scrollY <= stickEnd) {
      // Stick to viewport
      const translateY = scrollY - sectionTop + this.topOffset;
      transform = `translate3d(0, ${translateY}px, 0)`;
      willChange = 'transform';
    } else if (scrollY > stickEnd) {
      // Leave with the copy
      transform = `translate3d(0, ${travel}px, 0)`;
      willChange = 'transform';
    } else {
      // Reset to natural position
      transform = 'translate3d(0, 0, 0)';
      willChange = 'auto';
    }
    // Written only when they change.
    if (transform !== this._transform) { this._transform = transform; this.stickyElement.style.transform = transform; }
    if (willChange !== this._willChange) { this._willChange = willChange; this.stickyElement.style.willChange = willChange; }
  }

  start() {
    if (this.isActive) return;
    this.isActive = true;
    this.animate();
  }

  animate() {
    if (!this.isActive) return;
    this.updatePosition();
    requestAnimationFrame(() => this.animate());
  }

  stop() {
    this.isActive = false;
  }

  destroy() {
    this.stop();
    if (this.stickyElement) {
      this.stickyElement.style.position = '';
      this.stickyElement.style.top = '';
      this.stickyElement.style.transform = '';
      this.stickyElement.style.willChange = '';
      this._transform = this._willChange = undefined;
    }
  }
}

// Initialize sticky column
const stickyColumn = new StickyColumn();

// Expose for debugging
window.stickyColumn = stickyColumn;

export default stickyColumn;
