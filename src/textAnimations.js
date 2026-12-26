import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { afterLogo } from './logoTestAnim.js';
import { FILMED, STAGE } from './layout.js';

gsap.registerPlugin(ScrollTrigger);

// How copy arrives: it rises into place as it fades in, leaning a little and straightening up. What is made of parts (paragraphs, the
// form's fields) comes in one part just behind the other. It used to come into focus too, but an animated blur is drawn afresh at
// every step, and on a first visit the browser built a shader for each few pixels of it, holding the whole page still each time.
const AWAY = { autoAlpha: 0, y: 28, skewY: 2 }, HERE = { autoAlpha: 1, y: 0, skewY: 0 };
const BEHIND = 0.07; // s from one part to the next
const partsOf = (el) => (el.matches('.enterprise-right, .contact-form, .contact-footer, .curtains-block .heading-h2') ? [...el.children].filter((e) => e.tagName !== 'BR') : [el]);
// (CURTAINS DOWN, as large as phones and tablets have it, only fades where less motion is asked for.)
const awayOf = (el) => (el.matches('.curtains-block .heading-h2') && matchMedia('(prefers-reduced-motion: reduce)').matches ? { ...AWAY, y: 0, skewY: 0 } : AWAY);
const hide = (el) => gsap.set(partsOf(el), awayOf(el));
const show = (el) => gsap.set(partsOf(el), HERE);
const arrive = (el, { duration = 1, ease = 'expo.out', onComplete = null } = {}) =>
  gsap.fromTo(partsOf(el), awayOf(el), { ...HERE, duration, ease, stagger: BEHIND, overwrite: 'auto', onComplete });
const leave = (el) => gsap.to(partsOf(el), { ...awayOf(el), duration: 0.35, ease: 'power2.in', overwrite: 'auto' });

/**
 * Text Reveal Animations
 * Letter-by-letter reveals triggered by ScrollTrigger on scroll
 * Based on GSAP's SplitText reveal technique from CodePen
 */

class TextAnimations {
  constructor() {
    this.animatedElements = [];
    this.init();
  }

  // Get the correct scroller for ScrollTrigger based on device type
  getScroller() {
    // Check if smooth scroll is actually active (not just if the instance exists)
    return (window.smoothScroll && window.smoothScroll.isRunning) ? '#content' : window;
  }

  init() {
    // Wait for DOM to be ready and smooth scroll to initialize
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        afterLogo(() => this.setupSplits(), 100);
      });
    } else {
      afterLogo(() => this.setupSplits(), 100);
    }
  }

  // The start positions differ by width (setupSplits), so the reveals are only made again when that changes.
  layoutKey() {
    return `${window.innerWidth < 1024}|${window.innerWidth <= 1024}|${FILMED && STAGE.matches}`;
  }

  /** Takes back what was made of an element, so that it can come in another way. */
  undo(element) {
    if (element.anim) {
      element.anim.progress(1).kill();
      element.anim = null;
      element.textContent = element.originalText;
    }
    if (element._st) {
      element._st.kill();
      element._st = null;
    }
    gsap.killTweensOf(partsOf(element));
    gsap.set(partsOf(element), { clearProps: 'transform,opacity,visibility' });
    element._initSet = false;
  }

  setupSplits() {
    this._layout = this.layoutKey();
    // ========== SECTION 2 ANIMATIONS ==========
    const section2 = document.querySelector('[data-section="2"]');
    if (section2) {
      // Get animatable elements
      const tagline = section2.querySelector('.section-tagline');

      // EYE CANDY builds itself with the scroll (eyeCandyAnim.js).

      // The tagline appears once BEYOND PRETTY is nearly drawn (beyondSvgAnim.js).
    }

    // ========== SECTION 3 ANIMATIONS ==========
    const section3 = document.querySelector('[data-section="3"]');
    if (section3) {
      const enterpriseHeading = section3.querySelector('.heading-h2');
      const subtitleHeading = section3.querySelector('.heading-h3-regular');
      const buttons = section3.querySelector('.enterprise-buttons');
      const rightColumn = section3.querySelector('.enterprise-right');

      // 1. DESIGNER text - letter-by-letter fade like EYE CANDY
      if (enterpriseHeading) {
        this.createAnimation(enterpriseHeading, {
          start: 'top 70%', // Decrease to trigger further up in the viewport
          duration: 0.4,
          stagger: 0.02,
        });
      }

      // 2. "By trade." - letter-by-letter animation like EYE CANDY (desktop), simple fade on mobile
      if (subtitleHeading) {
        const isSmallScreen = window.innerWidth < 1024;
        if (isSmallScreen) {
          // On small screens, use simple fade animation to prevent character-by-character wrapping
          if (!subtitleHeading._initSet) {
            hide(subtitleHeading);
            subtitleHeading._initSet = true;
          }
          this.createScrollTriggerAnimation(subtitleHeading, {
            start: 'top 60%', // Slightly higher trigger than DESIGNER
            duration: 1,
            ease: 'expo.out',
          });
        } else {
          // On larger screens, use character-by-character animation
          this.createAnimation(subtitleHeading, {
            start: 'top 60%', // Slightly higher trigger than DESIGNER
            duration: 0.4,
            stagger: 0.02,
          });
        }
      }

      // 3. CTAs - animate based on scroll trigger (only on downward scroll)
      if (buttons) {
        this.createScrollTriggerAnimationDownOnly(buttons, {
          start: 'top 70%', // Trigger after "By trade."
          duration: 1,
          ease: 'expo.out',
        });
      }

      // 4. Right column - animate based on scroll trigger
      if (rightColumn) {
        const rightColumnStart = window.innerWidth < 1024 ? 'top 70%' : 'top 50%'; // main.js times section 2's wash by these too (updateSection2Wash)
        this.createScrollTriggerAnimation(rightColumn, {
          start: rightColumnStart, // On desktop just before the CTAs
          duration: 1.4,
          ease: 'expo.out',
        });
      }

      // Set up CTAs and right column initially hidden
      if (buttons) {
        hide(buttons);
      }
      if (rightColumn) {
        hide(rightColumn);
      }
    }

    // ========== SECTION 5 ANIMATIONS ==========
    const section5 = document.querySelector('[data-section="5"]');
    if (section5) {
      const workHeading = section5.querySelector('.heading-h1--gradient-work');
      const bigCatsHeading = section5.querySelector('.big-cats-heading');

      // Do NOT split characters for H1; simple fade + Y slide like work-overlays
      if (workHeading) {
        // Ensure normal HTML remains intact (no .char spans)
        if (workHeading._originalHTML) {
          workHeading.innerHTML = workHeading._originalHTML;
          delete workHeading._originalHTML;
        }
        // One-time initial hidden state to prevent first-paint flash
        if (!workHeading._initSet) {
          hide(workHeading);
          workHeading._initSet = true;
        }
        // Animate via container animation
        this.createScrollTriggerAnimation(workHeading, {
          start: 'top 60%',
          duration: 2,
          ease: 'expo.out'
        });
      }

      // Big Cats Heading - same beautiful fade in as h1
      if (bigCatsHeading) {
        // Ensure normal HTML remains intact (no .char spans)
        if (bigCatsHeading._originalHTML) {
          bigCatsHeading.innerHTML = bigCatsHeading._originalHTML;
          delete bigCatsHeading._originalHTML;
        }
        // One-time initial hidden state to prevent first-paint flash
        if (!bigCatsHeading._initSet) {
          hide(bigCatsHeading);
          bigCatsHeading._initSet = true;
        }
        // Animate via container animation
        this.createScrollTriggerAnimation(bigCatsHeading, {
          start: 'top 50%',
          duration: 2,
          ease: 'expo.out'
        });
      }

      // Instagram button - smooth fade in (entire button including icons)
      const instagramButton = section5.querySelector('.btn-instagram');
      if (instagramButton) {
        if (!instagramButton._initSet) {
          hide(instagramButton);
          instagramButton._initSet = true;
        }
        this.createScrollTriggerAnimation(instagramButton, {
          start: 'top 80%',
          duration: 1.4,
          ease: 'expo.out'
        });
      }
    }

    // ========== SECTION 6 ANIMATIONS ==========
    const section6 = document.querySelector('[data-section="6"]');
    if (section6) {
      const letsTalkHeading = section6.querySelector('.heading-h2--primary');
      const contactEmailWrapper = section6.querySelector('.contact-email-wrapper');
      const contactForm = section6.querySelector('.contact-form');
      const contactFooter = section6.querySelector('.contact-footer');

      // LET'S TALK text - letter-by-letter animation like DESIGNER
      if (letsTalkHeading) {
        this.createAnimation(letsTalkHeading, {
          start: 'top 88%', // Early: the heading arrives as the head turns for contact (main.js)
          duration: 0.4,
          stagger: 0.02,
        });
      }

      // Contact email wrapper - pre-set hidden to avoid first-scroll flash, then animate in
      if (contactEmailWrapper) {
        if (!contactEmailWrapper._initSet) {
          hide(contactEmailWrapper);
          contactEmailWrapper._initSet = true;
        }
        this.createScrollTriggerAnimation(contactEmailWrapper, {
          start: 'top 90%',
          duration: 1.2,
          ease: 'expo.out'
        });
      }

      // Contact form - pre-set hidden to avoid first-scroll flash, then animate in
      if (contactForm) {
        if (!contactForm._initSet) {
          hide(contactForm);
          contactForm._initSet = true;
        }
        this.createScrollTriggerAnimation(contactForm, {
          start: 'top 80%',
          duration: 1.6,
          ease: 'expo.out'
        });
      }

      // Contact footer - pre-set hidden to avoid first-scroll flash, then animate in
      if (contactFooter) {
        if (!contactFooter._initSet) {
          hide(contactFooter);
          contactFooter._initSet = true;
        }
        const contactFooterStart = window.innerWidth < 1024 ? 'top 75%' : 'top 60%';
        this.createScrollTriggerAnimation(contactFooter, {
          start: contactFooterStart,
          duration: 1.6,
          ease: 'expo.out'
        });
      }

      // Curtains block - split text animation for each text span separately
      const curtains = section6.querySelector('.curtains-block .heading-h2'), curtainsLogo = section6.querySelector('.curtains-logo');
      const curtainsText1 = section6.querySelector('.curtains-text-1'), curtainsText2 = section6.querySelector('.curtains-text-2');
      // Large, on phones and on tablets upright (phone.css), it arrives as copy does: its two lines and the logo, one just behind the other.
      // Otherwise letter by letter. (A tablet can be turned.)
      const large = FILMED && STAGE.matches;
      if (curtains._large !== undefined && curtains._large !== large) [curtains, curtainsText1, curtainsText2, curtainsLogo].forEach((el) => this.undo(el));
      curtains._large = large;
      if (large) {
        if (!curtains._initSet) {
          hide(curtains);
          curtains._initSet = true;
        }
        this.createScrollTriggerAnimation(curtains, { start: 'top 78%', duration: 0.8, ease: 'expo.out' });
      }

      // Responsive start values for smaller screens (<= 1024, as styles.css shortens the room below at that width;
      // with < 1024, a 1024px-wide window never scrolled far enough to reveal CURTAINS DOWN)
      const isSmallScreen = window.innerWidth <= 1024;
      const curtainsText1Start = isSmallScreen ? 'top 75%' : 'top 60%';
      const curtainsText2Start = isSmallScreen ? 'top 77%' : 'top 62%';
      
      if (!large) {
        this.createAnimation(curtainsText1, {
          start: curtainsText1Start,
          duration: 0.6,
          stagger: 0.03,
        });
      }
      
      if (!large) {
        this.createAnimation(curtainsText2, {
          start: curtainsText2Start,
          duration: 0.6,
          stagger: 0.03,
        });
      }
      
      // Curtains logo - smooth fade in (same timing as curtains-text-2)
      if (!large) {
        if (!curtainsLogo._initSet) {
          hide(curtainsLogo);
          curtainsLogo._initSet = true;
        }
        this.createScrollTriggerAnimation(curtainsLogo, {
          start: curtainsText2Start,
          duration: 1.6,
          ease: 'expo.out'
        });
      }
    }
  }

  createAnimation(element, options = {}) {
    // Reset if needed
    if (element.anim) {
      element.anim.progress(1).kill();
      if (element.originalText) {
        element.textContent = element.originalText;
      }
    }

    // Store original text
    element.originalText = element.textContent;

    // Manually split into chars
    const chars = this.splitIntoChars(element);
    
    // Store reference
    element.chars = chars;

    // Default options
    const {
      start = 'top 70%',
      duration = 0.6,
      stagger = 0.02,
      delay = 0,
      onComplete = null,
      onReverse = null,
    } = options;

    // Track state to prevent rapid toggle flicker
    let hasEntered = false;
    let reverseTimeout = null;

    // Create animation using ScrollTrigger with debounced reverse
    const anim = element.anim = gsap.from(chars, {
      scrollTrigger: {
        trigger: element,
        start: start,
        scroller: this.getScroller(),
        onEnter: () => {
          hasEntered = true;
          // Clear any pending reverse
          if (reverseTimeout) {
            clearTimeout(reverseTimeout);
            reverseTimeout = null;
          }
          // Call onComplete callback if provided
          if (onComplete) onComplete();
        },
        onLeaveBack: () => {
          // Only reverse if we've been visible for at least 200ms (debounce rapid scrolling)
          if (hasEntered) {
            reverseTimeout = setTimeout(() => {
              if (element.anim === anim && anim.scrollTrigger) { // (not one set up since, for another layout)
                anim.reverse();
              }
              // Call onReverse callback if provided
              if (onReverse) onReverse();
            }, 200);
          }
        },
        onEnterBack: () => {
          // Re-entering, clear the reverse timeout and play forward
          if (reverseTimeout) {
            clearTimeout(reverseTimeout);
            reverseTimeout = null;
          }
          if (element.anim) {
            element.anim.play();
          }
        },
      },
      duration: duration,
      ease: 'circ.out',
      y: 80,
      opacity: 0,
      stagger: stagger,
      delay: delay,
    });

    this.animatedElements.push(element);
  }

  createScrambleAnimation(element, options = {}) {
    // Store original text
    const originalText = element.textContent;
    element.originalText = originalText;
    
    // Character set for scrambling
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!@#$%^&*().,?';
    
    const {
      start = 'top 70%',
      duration = 1.2,
    } = options;

    // Set initial state
    gsap.set(element, { autoAlpha: 0 });

    // Create scramble object
    const scrambleObj = { progress: 0 };
    let scrambleInterval = null;

    if (element._st) element._st.kill();
    
    element._st = ScrollTrigger.create({
      trigger: element,
      start: start,
      scroller: this.getScroller(),
      onEnter: () => {
        // Fade in and scramble
        gsap.set(element, { autoAlpha: 1 });
        
        if (scrambleInterval) clearInterval(scrambleInterval);
        
        // Animate progress from 0 to 1
        gsap.to(scrambleObj, {
          progress: 1,
          duration: duration,
          ease: 'power2.out',
          onUpdate: () => {
            const progress = scrambleObj.progress;
            const revealedChars = Math.floor(originalText.length * progress);
            
            let displayText = '';
            for (let i = 0; i < originalText.length; i++) {
              if (i < revealedChars) {
                // Character is revealed
                displayText += originalText[i];
              } else if (originalText[i] === ' ') {
                // Keep spaces
                displayText += ' ';
              } else {
                // Scramble remaining characters
                displayText += chars[Math.floor(Math.random() * chars.length)];
              }
            }
            element.textContent = displayText;
          },
          onComplete: () => {
            element.textContent = originalText;
          }
        });
      },
      onLeaveBack: () => {
        // Fade out when scrolling back up
        gsap.to(element, { 
          autoAlpha: 0, 
          duration: 0.4, 
          ease: 'power2.in',
          onComplete: () => {
            scrambleObj.progress = 0;
            element.textContent = originalText;
          }
        });
      },
    });

    this.animatedElements.push(element);
  }

  splitIntoChars(element) {
    const text = element.textContent;
    const chars = text.split('').map(char => {
      if (char === ' ') {
        return '<span class="char char-space"> </span>';
      }
      return `<span class="char">${char}</span>`;
    });
    
    element.innerHTML = chars.join('');
    return element.querySelectorAll('.char');
  }

  createScrollTriggerAnimation(element, options = {}) {
    const {
      start = 'top 70%',
      duration = 1,
      ease = 'expo.out',
    } = options;

    // Track state to prevent rapid toggle flicker
    let hasEntered = false;
    let reverseTimeout = null;

    // Kill any existing animation, and the trigger made for another width
    if (element._tl) element._tl.kill();
    if (element._st) element._st.kill();

    // Create ScrollTrigger
    const trigger = element._st = ScrollTrigger.create({
      trigger: element,
      start: start,
      scroller: this.getScroller(),
      onEnter: () => {
        hasEntered = true;
        // Clear any pending reverse
        if (reverseTimeout) {
          clearTimeout(reverseTimeout);
          reverseTimeout = null;
        }
        // Animate in
        arrive(element, { duration, ease });
      },
      onLeaveBack: () => {
        // Only reverse if we've been visible for at least 200ms (debounce rapid scrolling)
        if (hasEntered) {
          reverseTimeout = setTimeout(() => {
            // Animate out (unless it has been set up again since, for another layout: a tablet was turned)
            if (element._st === trigger) leave(element);
          }, 200);
        }
      },
      onEnterBack: () => {
        // Re-entering, clear the reverse timeout and animate back in
        if (reverseTimeout) {
          clearTimeout(reverseTimeout);
          reverseTimeout = null;
        }
        arrive(element, { duration, ease });
      },
    });

    this.animatedElements.push(element);
  }

  createScrollTriggerAnimationDownOnly(element, options = {}) {
    const {
      start = 'top 70%',
      duration = 1,
      ease = 'expo.out',
    } = options;

    // Track state to prevent rapid toggle flicker
    let hasEntered = false;
    let reverseTimeout = null;

    // Kill any existing animation, and the trigger made for another width
    if (element._tl) element._tl.kill();
    if (element._st) element._st.kill();

    // Create ScrollTrigger
    const trigger = element._st = ScrollTrigger.create({
      trigger: element,
      start: start,
      scroller: this.getScroller(),
      onEnter: () => {
        hasEntered = true;
        // Clear any pending reverse
        if (reverseTimeout) {
          clearTimeout(reverseTimeout);
          reverseTimeout = null;
        }
        // Animate in
        arrive(element, { duration, ease });
      },
      onLeaveBack: () => {
        // Only reverse if we've been visible for at least 200ms (debounce rapid scrolling)
        if (hasEntered) {
          reverseTimeout = setTimeout(() => {
            // Animate out (unless it has been set up again since, for another layout: a tablet was turned)
            if (element._st === trigger) leave(element);
          }, 200);
        }
      },
      onEnterBack: () => {
        // Re-entering from top - just ensure it's visible without animation
        if (reverseTimeout) {
          clearTimeout(reverseTimeout);
          reverseTimeout = null;
        }
        // Instantly set to visible state without animation
        show(element);
      },
    });

    this.animatedElements.push(element);
  }

  refresh() {
    ScrollTrigger.refresh();
  }

  destroy() {
    this.animatedElements.forEach(element => {
      if (element.anim) {
        element.anim.kill();
      }
      // Restore original content based on how it was split
      if (element._originalHTML) {
        element.innerHTML = element._originalHTML;
      } else if (element.originalText) {
        element.textContent = element.originalText;
      }
    });
    this.animatedElements = [];
  }
}

// Initialize
const textAnimations = new TextAnimations();

// A refresh moves the triggers by itself; the reveals are only set up again when the layout crosses a breakpoint.
// (Set up on every refresh, as they used to be, they left their old triggers behind each time, so a few dozen of
// them ran side by side, and the headings' letters were rebuilt while they were on screen.)
ScrollTrigger.addEventListener('refresh', () => {
  if (textAnimations._layout !== undefined && textAnimations._layout !== textAnimations.layoutKey()) textAnimations.setupSplits();
});

// Expose for debugging
window.textAnimations = textAnimations;

export default textAnimations;
