/**
 * Custom Sticky Column Handler for Smooth Scroll
 * Implements sticky behavior for enterprise-left column
 * since position: sticky doesn't work with transform-based scrolling
 */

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
        height: this.stickyParent.offsetHeight,
        sticky: this.stickyElement.offsetHeight,
      };
    }
    const sectionTop = this._m.top;
    const sectionBottom = sectionTop + this._m.height;
    const stickyHeight = this._m.sticky;
    
    // When to start sticking (section enters viewport)
    const stickStart = sectionTop - this.topOffset;
    
    // When to stop sticking (bottom of sticky element reaches bottom of section)
    const stickEnd = sectionBottom - stickyHeight - this.topOffset;
    
    let transform, willChange;
    if (scrollY >= stickStart && scrollY <= stickEnd) {
      // Stick to viewport
      const translateY = scrollY - sectionTop + this.topOffset;
      transform = `translate3d(0, ${translateY}px, 0)`;
      willChange = 'transform';
    } else if (scrollY > stickEnd) {
      // Pin to bottom of section
      const translateY = sectionBottom - sectionTop - stickyHeight;
      transform = `translate3d(0, ${translateY}px, 0)`;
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
