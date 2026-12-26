import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { afterLogo } from './logoTestAnim.js';

gsap.registerPlugin(ScrollTrigger);

/**
 * Text Reveal Effect for Section 3 - Right Column
 * Splits text into words and animates opacity on scroll
 * Similar to CRED's "Not everyone makes it in" section
 */

class TextReveal {
  constructor() {
    this.init();
  }

  init() {
    // Wait for both DOM and window load, plus smooth scroll initialization
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        window.addEventListener('load', () => {
          // Wait for smooth scroll to initialize
          afterLogo(() => this.setup(), 800);
        });
      });
    } else if (document.readyState === 'interactive') {
      window.addEventListener('load', () => {
        afterLogo(() => this.setup(), 800);
      });
    } else {
      // Page already loaded, setup with delay for smooth scroll
      afterLogo(() => this.setup(), 800);
    }
  }

  setup() {
    // Select all paragraphs in the enterprise-right column
    const paragraphs = document.querySelectorAll('.enterprise-right .body-default');
    
    if (paragraphs.length === 0) {
      setTimeout(() => this.setup(), 1000);
      return;
    }

    // Process all paragraphs and collect all word spans
    const allWordSpans = [];
    
    paragraphs.forEach((paragraph, index) => {
      const words = this.splitIntoWords(paragraph.innerHTML);
      
      // Replace paragraph content with wrapped words
      const wrappedHTML = words
        .map((word, wordIndex) => {
          if (word.trim().startsWith('<img')) {
            return `<span class="text-reveal-word" style="opacity: 0.25;">${word}</span>`;
          }
          return `<span class="text-reveal-word" style="opacity: 0.25;">${word}</span>`;
        })
        .join(' ');
      
      paragraph.innerHTML = wrappedHTML;
      
      // Collect word spans from this paragraph
      const wordSpans = paragraph.querySelectorAll('.text-reveal-word');
      allWordSpans.push(...Array.from(wordSpans));
    });

    if (allWordSpans.length === 0) {
      return;
    }

    // Make only the first 8 words across ALL paragraphs white
    const initialWhiteWords = Math.min(8, allWordSpans.length);
    allWordSpans.slice(0, initialWhiteWords).forEach(span => {
      span.style.opacity = '1';
    });

    // Each word turns white as its top goes from 72% to 68% of the way down the screen. One trigger runs them all, over
    // the whole column, with each word at its own place along it: one per word meant a hundred and more of them to
    // check on every frame of scrolling anywhere on the page.
    const FROM = 0.72, TO = 0.68;
    const column = paragraphs[0].closest('.enterprise-right');
    const words = allWordSpans.slice(initialWhiteWords);
    const topOf = (node) => { let y = 0; for (let n = node; n; n = n.offsetParent) y += n.offsetTop || 0; return y; };
    const timeline = gsap.timeline({ paused: true });
    // In pixels of scrolling: the timeline's length is the trigger's.
    const tweens = words.map((word) => gsap.fromTo(word, { opacity: 0.25 }, { opacity: 1, ease: 'none', duration: 1, immediateRender: false }));
    tweens.forEach((tween) => timeline.add(tween, 0));
    const tail = gsap.to({}, { duration: 0.001 }); // holds the timeline to the column's length
    const travel = () => column.offsetHeight + window.innerHeight * (FROM - TO);
    const lay = () => {
      const top = topOf(column), fade = window.innerHeight * (FROM - TO);
      const at = words.map((word) => topOf(word) - top); // read them all, then place them
      tweens.forEach((tween, i) => tween.duration(fade).startTime(Math.max(0, at[i])));
      timeline.add(tail, travel());
    };
    lay();
    ScrollTrigger.create({
      animation: timeline,
      trigger: column,
      start: `top ${FROM * 100}%`,
      end: () => `+=${travel()}`,
      scrub: 0.2, // Faster scrub for snappier response
      invalidateOnRefresh: false,
    });
    ScrollTrigger.addEventListener('refreshInit', lay);

    // Refresh ScrollTrigger to recalculate positions
    ScrollTrigger.refresh();
  }

  splitIntoWords(html) {
    // Create a temporary div to parse HTML
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    
    const words = [];
    const nodes = Array.from(tempDiv.childNodes);
    
    nodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        // Split text nodes into words
        const textWords = node.textContent.split(/(\s+)/);
        words.push(...textWords.filter(w => w.trim().length > 0 || w === ' '));
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        // Keep element nodes (like img tags) intact
        words.push(node.outerHTML);
      }
    });
    
    return words;
  }

  // Clean up ScrollTrigger instances
  destroy() {
    ScrollTrigger.getAll().forEach(trigger => trigger.kill());
  }

  // Refresh ScrollTrigger (useful for dynamic content)
  refresh() {
    ScrollTrigger.refresh();
  }
}

// Initialize the text reveal effect
const textReveal = new TextReveal();

// Expose for debugging
window.textReveal = textReveal;

// Export for external use
export default textReveal;
