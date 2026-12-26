import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { scrollAlpha, wheelDeltaPx } from './scrollFeel.js';
import { contactTop } from './contactPlace.js';

gsap.registerPlugin(ScrollTrigger);

/** Where the page goes for a link to one of its sections. */
const placeOf = (el) => (el.id === 'contact' ? contactTop() : el.offsetTop);

/**
 * Custom Smooth Scrolling Implementation
 * Lightweight smooth scrolling with ScrollTrigger integration
 */

class SmoothScroll {
  constructor() {
    this.scrollTarget = 0;
    this.scrollCurrent = 0;
    // Damping is per second, not per frame (scrollFeel.js), so high-refresh screens glide the same way.
    this.lastFrameMs = 0;
    this.isRunning = false;
    this.rafId = null;
    this.content = null;
    this.velocity = 0;
    this.lastScrollTarget = 0;
    this.isTouchDevice = this.detectTouchDevice();
    // Keyboard scrolling state
    this.keysPressed = new Set();
    this.keyScrollSpeed = 0;
    this.keyScrollRafId = null;
    // The furthest the page scrolls, kept until something changes it: reading it from layout on every wheel event
    // made the browser lay the page out in the middle of a scroll.
    this._max = null;
    this._written = null;   // where the page was last put
    this._barAt = -1;       // where the scrollbar's thumb was last put
    this._jump = 0;         // the programmatic scroll under way (scrollTo, animateScrollTo)
    this._loop = () => this.onScroll();
    this.init();
  }

  getNavigationType() {
    try {
      const nav = performance.getEntriesByType?.('navigation')?.[0];
      if (nav && typeof nav.type === 'string') return nav.type;
    } catch {}

    // Legacy fallback
    try {
      // 2 === TYPE_BACK_FORWARD
      if (performance?.navigation && typeof performance.navigation.type === 'number') {
        return performance.navigation.type === 2 ? 'back_forward' : 'navigate';
      }
    } catch {}

    return 'navigate';
  }

  persistHomeScrollPosition() {
    try {
      const y = this.isTouchDevice ? (window.scrollY || 0) : (this.scrollCurrent || 0);
      sessionStorage.setItem('__homeScrollY', String(Math.round(y)));
    } catch {}
  }

  restoreHomeScrollPositionIfNeeded() {
    // Only restore on back/forward navigations and only when home URL isn't
    // explicitly driving a scroll via project param/hash.
    const navType = this.getNavigationType();
    if (navType !== 'back_forward') return;

    const hasProjectKey = (() => {
      try {
        const qs = new URLSearchParams(window.location.search);
        if (qs.get('project')) return true;
        const hs = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
        return !!hs.get('project');
      } catch {
        return false;
      }
    })();
    if (hasProjectKey) return;

    let y = null;
    try {
      const raw = sessionStorage.getItem('__homeScrollY');
      if (raw != null && raw !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) y = parsed;
      }
    } catch {}
    if (y == null) return;

    // Clamp to max scroll so we don't overshoot if content height changed.
    y = Math.max(0, Math.min(y, this.maxScroll()));

    this.scrollTarget = y;
    this.scrollCurrent = y;

    if (this.scrollbarContainer) this.scrollbarContainer.scrollTop = y;
    if (this.content) this.content.style.transform = `translate3d(0, -${Math.round(y * 100) / 100}px, 0)`;
  }

  /** The furthest the page scrolls. */
  maxScroll() {
    if (!this.content) return 0;
    if (this._max === null) this._max = Math.max(0, this.content.scrollHeight - window.innerHeight);
    return this._max;
  }

  clampTarget() {
    this.scrollTarget = Math.max(0, Math.min(this.scrollTarget, this.maxScroll()));
  }

  /** A wheel, key, touch or drag takes over from a jump under way (a nav link's, the side strip's). */
  cancelJump() {
    this._jump++;
  }

  detectTouchDevice() {
    return (
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      navigator.msMaxTouchPoints > 0
    );
  }

  init() {
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.setup());
    } else {
      this.setup();
    }
  }

  setup() {
    this.content = document.getElementById('content');
    if (!this.content) return;
    
    // Skip smooth scroll setup on touch devices
    if (this.isTouchDevice) {
      console.log('Touch device detected - smooth scrolling disabled');
      this.scrollCurrent = window.scrollY || 0;

      // Native scrolling: just keep scrollCurrent in step for modules that read it.
      window.addEventListener('scroll', () => { this.scrollCurrent = window.scrollY || 0; }, { passive: true });

      // A finger on the page takes over from a jump under way.
      for (const type of ['touchstart', 'wheel']) window.addEventListener(type, () => this.cancelJump(), { passive: true });

      // Handle anchor links smoothly
      this.setupAnchorLinks();
      SmoothScroll.installGlobalAnchorInterceptor(this);
      return;
    }
    
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    
    // Get initial scroll position
    this.scrollTarget = window.scrollY || 0;
    this.scrollCurrent = this.scrollTarget;

    // Set up smooth scroll container
    document.body.style.position = 'fixed';
    document.body.style.top = '0';
    document.body.style.left = '0';
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    
    // Create a fake scrollbar container
    this.scrollbarContainer = document.createElement('div');
    this.scrollbarContainer.id = 'smooth-scroll-scrollbar';
    this.scrollbarContainer.style.cssText = `
      position: fixed;
      top: 0;
      right: 0;
      width: 20px;
      height: 100vh;
      overflow-y: scroll;
      overflow-x: hidden;
      z-index: 9999;
      pointer-events: auto;
    `;
    
    // Create inner content for scrollbar (needs to be taller to create scrollbar)
    this.scrollbarInner = document.createElement('div');
    this.scrollbarInner.id = 'smooth-scroll-scrollbar-inner';
    this.scrollbarInner.style.cssText = `
      width: 1px;
      height: ${this.content.scrollHeight}px;
      pointer-events: none;
    `;
    
    this.scrollbarContainer.appendChild(this.scrollbarInner);
    document.body.appendChild(this.scrollbarContainer);
    
    // Prevent wheel events on scrollbar - pass through to main scroll handler
    this.scrollbarContainer.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // Manually trigger the main wheel handler
      this.onWheel(e);
    }, { passive: false });
    
    // Track if user is dragging the scrollbar thumb
    this.isScrollbarScrolling = false;
    this.scrollbarContainer.addEventListener('mousedown', () => {
      this.isScrollbarScrolling = true;
      this.cancelJump();
    }, { passive: true });
    
    document.addEventListener('mouseup', () => {
      this.isScrollbarScrolling = false;
    }, { passive: true });
    
    // Listen to scrollbar scroll events (for dragging the thumb)
    this.scrollbarContainer.addEventListener('scroll', (e) => {
      if (this.isScrollbarScrolling) {
        this.scrollTarget = this._barAt = this.scrollbarContainer.scrollTop;
      }
    }, { passive: true });
    
    // Update scrollbar height on resize
    this.updateScrollbarHeight = () => {
      if (this.scrollbarInner && this.content) {
        this.scrollbarInner.style.height = `${this.content.scrollHeight}px`;
      }
    };
    
    // The page's length changes as fonts and pictures arrive, and with the layout.
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => { this._max = null; this.updateScrollbarHeight(); }).observe(this.content);
    }

    // Listen for wheel events
  window.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
    
    // Listen for keyboard events
    window.addEventListener('keydown', this.onKeyDown.bind(this), { passive: false });
    window.addEventListener('keyup', this.onKeyUp.bind(this), { passive: false });
    window.addEventListener('blur', this.onWindowBlur.bind(this), { passive: true });
    
    // Listen for touchpad/touch events
    window.addEventListener('touchstart', this.onTouchStart.bind(this), { passive: true });
    window.addEventListener('touchmove', this.onTouchMove.bind(this), { passive: false });
    window.addEventListener('touchend', this.onTouchEnd.bind(this), { passive: true });
    
    // Configure ScrollTrigger to work with smooth scroll
    ScrollTrigger.defaults({
      scroller: this.content
    });
    
    // Update ScrollTrigger's scroll position manually
    ScrollTrigger.scrollerProxy(this.content, {
      scrollTop: (value) => {
        if (arguments.length) {
          this.scrollTarget = value;
          this.scrollCurrent = value;
        }
        return this.scrollCurrent;
      },
      getBoundingClientRect() {
        return {
          top: 0,
          left: 0,
          width: window.innerWidth,
          height: window.innerHeight
        };
      }
    });

    // Restore scroll position (e.g., when coming back from a project page)
    this.restoreHomeScrollPositionIfNeeded();

    // Persist scroll position when leaving the page (supports back/forward restore)
    window.addEventListener('pagehide', () => this.persistHomeScrollPosition(), { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.persistHomeScrollPosition();
    }, { passive: true });

    // Start animation loop
    this.start();
    
    // Handle anchor links
    this.setupAnchorLinks();
    
    // (ScrollTrigger refreshes itself on a resize, once it has settled. Refreshing here as well, on every event of
    // it, re-measured the whole page dozens of times while a window was being dragged.)
    window.addEventListener('resize', () => {
      this._max = null;
      this.updateScrollbarHeight();
      this.clampTarget();
    });
    ScrollTrigger.addEventListener('refresh', () => { this._max = null; });
  }

  onWheel(e) {
    // During a page transition nothing scrolls the page being left.
    if (window.__navLock) { e.preventDefault(); return; }
    // When project overlay is open, allow native scrolling (don't hijack wheel).
    if (window.__projectOverlayOpen) return;

    e.preventDefault();
    
    // Pinch-zoom on trackpads arrives as ctrl+wheel; it isn't a scroll.
    if (e.ctrlKey) return;

    this.cancelJump();
    this.scrollTarget += wheelDeltaPx(e);
    this.clampTarget();
  }

  onKeyDown(e) {
    // When project overlay is open, allow native scrolling (don't hijack keys).
    if (window.__projectOverlayOpen || window.__navLock) return;

    // Only handle keyboard scrolling if not in an input/textarea/contenteditable
    const target = e.target;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.contentEditable === 'true') {
      return; // Let default behavior handle input fields
    }

    const key = e.key;
    if (this.keysPressed.has(key)) {
      return; // Key already pressed, ignore repeat events
    }

    let shouldHandle = false;
    let scrollDirection = 0;
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(key)) this.cancelJump();

    switch (key) {
      case 'ArrowDown':
        scrollDirection = 1;
        shouldHandle = true;
        break;
      case 'ArrowUp':
        scrollDirection = -1;
        shouldHandle = true;
        break;
      case 'PageDown':
        this.scrollTarget += window.innerHeight;
        this.clampTarget();
        e.preventDefault();
        return;
      case 'PageUp':
        this.scrollTarget -= window.innerHeight;
        this.clampTarget();
        e.preventDefault();
        return;
      case ' ': // Spacebar
        if (!e.shiftKey) {
          this.scrollTarget += window.innerHeight; // Space scrolls down
        } else {
          this.scrollTarget -= window.innerHeight; // Shift+Space scrolls up
        }
        this.clampTarget();
        e.preventDefault();
        return;
      case 'Home':
        this.scrollTarget = 0;
        e.preventDefault();
        return;
      case 'End':
        this.scrollTarget = this.maxScroll();
        e.preventDefault();
        return;
      default:
        return; // Don't prevent default for other keys
    }

    if (shouldHandle) {
      e.preventDefault();
      this.keysPressed.add(key);
      // Per second, so a held key scrolls the page as fast on a 240 Hz screen as on a 60 Hz one.
      this.keyScrollSpeed = scrollDirection * Math.max(30, window.innerHeight * 0.04) * 60;
      this.startKeyScrolling();
    }
  }

  onKeyUp(e) {
    if (window.__projectOverlayOpen) return;
    const key = e.key;
    if (this.keysPressed.has(key)) {
      this.keysPressed.delete(key);
      
      // If no arrow keys are pressed anymore, stop continuous scrolling
      if (!this.hasActiveArrowKeys()) {
        this.stopKeyScrolling();
      }
    }
  }

  onWindowBlur() {
    // Stop all key scrolling when window loses focus
    this.keysPressed.clear();
    this.stopKeyScrolling();
  }

  hasActiveArrowKeys() {
    return this.keysPressed.has('ArrowUp') || this.keysPressed.has('ArrowDown');
  }

  startKeyScrolling() {
    if (this.keyScrollRafId) return; // Already scrolling
    
    let last = 0;
    const scrollStep = (now) => {
      if (!this.hasActiveArrowKeys()) {
        this.stopKeyScrolling();
        return;
      }

      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      this.scrollTarget += this.keyScrollSpeed * dt;
      this.clampTarget();

      this.keyScrollRafId = requestAnimationFrame(scrollStep);
    };
    
    this.keyScrollRafId = requestAnimationFrame(scrollStep);
  }

  stopKeyScrolling() {
    if (this.keyScrollRafId) {
      cancelAnimationFrame(this.keyScrollRafId);
      this.keyScrollRafId = null;
    }
  }

  touchStartY = 0;
  touchLastY = 0;

  onTouchStart(e) {
    this.cancelJump();
    this.touchStartY = e.touches[0].clientY;
    this.touchLastY = this.touchStartY;
  }

  onTouchMove(e) {
    if (!e.touches[0] || window.__projectOverlayOpen || window.__navLock) return;
    
    const touchY = e.touches[0].clientY;
    const delta = this.touchLastY - touchY;
    this.touchLastY = touchY;
    
    this.scrollTarget += delta * 2;
    this.clampTarget();
  }

  onTouchEnd(e) {
    this.touchStartY = 0;
    this.touchLastY = 0;
  }

  onScroll() {
    if (!this.content) return;
    // Touch devices use native scrolling; never translate the content container.
    // This guards against other modules calling `start()`/`onScroll()` during overlay transitions.
    if (this.isTouchDevice) return;
    
    const now = performance.now();
    const dt = this.lastFrameMs ? (now - this.lastFrameMs) / 1000 : 1 / 60;
    this.lastFrameMs = now;

    // Ease toward the target (time-based, see scrollFeel.js)
    const diff = this.scrollTarget - this.scrollCurrent;
    this.velocity = diff * scrollAlpha(dt);
    this.scrollCurrent += this.velocity;

    // Stop animating when very close to target (prevents infinite small movements)
    if (Math.abs(this.scrollTarget - this.scrollCurrent) < 0.1) {
      this.scrollCurrent = this.scrollTarget;
    }
    
    // Round to avoid sub-pixel jitter
    const rounded = Math.round(this.scrollCurrent * 100) / 100;
    
    const moved = rounded !== this._written;

    // The scrollbar's thumb follows (but not while it's being dragged). Setting a scroll position makes the browser
    // lay the page out there and then, so it comes first, before anything this frame has changed the page, and only
    // once the thumb would move by a pixel of the screen; and to the exact place as the page comes to rest.
    if (this.scrollbarContainer && !this.isScrollbarScrolling && this._barAt !== rounded) {
      const pixel = this.maxScroll() / Math.max(1, window.innerHeight * (window.devicePixelRatio || 1));
      if (!moved || Math.abs(this._barAt - rounded) >= pixel) {
        this.scrollbarContainer.scrollTop = rounded;
        this._barAt = rounded;
      }
    }

    if (moved) {
      this._written = rounded;
      this.content.style.transform = `translate3d(0, -${rounded}px, 0)`;
    }
    // Keep the pinned enterprise column in step with the page in this same frame (else it jitters).
    window.stickyColumn?.updatePosition?.(rounded);

    // (A refresh updates the triggers itself; at rest there is nothing to tell them.)
    if (moved) ScrollTrigger.update();
    
    // Continue animation loop
    if (this.isRunning) {
      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  setupAnchorLinks() {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
      anchor.addEventListener('click', (e) => {
        // If the global capture interceptor already handled this click, skip.
        if (e.__smoothScrollHandled) return;
        const href = anchor.getAttribute('href');
        if (href === '#' || href === '') return;
        
        e.preventDefault();
        const target = document.querySelector(href);
        if (target) {
          const targetTop = placeOf(target);
          
          // Use custom smooth animation for both touch and non-touch devices
          if (this.isTouchDevice) {
            // Animated scroll for touch devices
            this.animateScrollTo(targetTop, 1000);
          } else {
            // Custom smooth scroll for desktop
            this.scrollTo(targetTop);
          }
        }
      });
    });
  }

  // Custom animated scroll that works on touch devices
  animateScrollTo(target, duration = 1000) {
    const start = window.scrollY;
    const distance = target - start;
    const startTime = performance.now();
    const jump = ++this._jump; // a newer one, or the visitor's own scrolling, takes over from it

    const animate = (currentTime) => {
      if (jump !== this._jump) return;
      const elapsed = Math.max(0, currentTime - startTime);
      const progress = Math.min(elapsed / duration, 1);
      
      // Easing function for smooth animation (ease-in-out cubic)
      const easeProgress = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      
      const currentPosition = start + (distance * easeProgress);
      window.scrollTo(0, currentPosition);
      
      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };
    
    requestAnimationFrame(animate);
  }

  // Global handler to intercept anchor clicks early on touch devices
  // Guards against default hash navigation before our per-anchor listeners attach
  static installGlobalAnchorInterceptor(instance) {
    if (!instance || !instance.isTouchDevice) return;
    if (window.__anchorInterceptorInstalled) return;
    window.__anchorInterceptorInstalled = true;

    document.addEventListener('click', (e) => {
      const link = e.target.closest && e.target.closest('a[href^="#"]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href === '#') return;

      const target = document.querySelector(href);
      if (!target) return;

      // Prevent default jump and route through our animator
      e.preventDefault();
      // Mark so per-anchor listeners don't also run animateScrollTo.
      e.__smoothScrollHandled = true;
      const targetTop = placeOf(target);
      instance.animateScrollTo(targetTop, 1000);
    }, true); // capture to intercept before default
  }

  scrollTo(target, duration = 1000, onComplete) {
    // On touch devices, use native scroll animation
    if (this.isTouchDevice) {
      this.animateScrollTo(target, duration);
      if (typeof onComplete === 'function') {
        setTimeout(onComplete, duration);
      }
      return;
    }

    // Smoothly animate to target position for desktop
    const start = this.scrollTarget;
    const distance = target - start;
    const startTime = performance.now();
    const jump = ++this._jump; // a newer one, or the visitor's own scrolling, takes over from it

    const animate = (currentTime) => {
      if (jump !== this._jump) return;
      const elapsed = Math.max(0, currentTime - startTime);
      const progress = Math.min(elapsed / duration, 1);
      
      // Easing function for smooth animation (ease-in-out)
      const easeProgress = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      
      this.scrollTarget = start + (distance * easeProgress);
      
      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        if (typeof onComplete === 'function') onComplete();
      }
    };
    
    requestAnimationFrame(animate);
  }

  start() {
    // Touch devices do not run the smooth-scroll RAF loop.
    if (this.isTouchDevice) return;
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastFrameMs = 0;
    this._written = null;
    this.onScroll();
  }

  stop() {
    this.isRunning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
    }
  }

  destroy() {
    this.stop();
    this.stopKeyScrolling();
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.left = '';
    document.body.style.width = '';
    document.body.style.overflow = '';
    
    if (this.content) {
      this.content.style.transform = '';
    }
    
    if (this.scrollbarContainer) {
      this.scrollbarContainer.remove();
      this.scrollbarContainer = null;
      this.scrollbarInner = null;
    }
    
    ScrollTrigger.scrollerProxy(this.content, null);
  }
}

// Initialize smooth scroll
const smoothScroll = new SmoothScroll();

// Expose for debugging
window.smoothScroll = smoothScroll;

export default smoothScroll;
