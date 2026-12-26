import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { afterLogo } from './logoTestAnim.js';
import { uncover } from './workCardsAnimation.js';
import { FILMED } from './layout.js';

gsap.registerPlugin(ScrollTrigger);

/**
 * Big Cats Image Reveal Animation
 * 
 * Wraps each image in a container that clips it, and uncovers it there from the bottom as it scrolls in, one just behind the other.
 */


function initBigCatsReveal() {
    const images = document.querySelectorAll('.big-cats-grid .big-cat-image');

    if (!images.length) {
        console.warn('No big cat images found');
        return;
    }

    // Wrap each image in a reveal container
    images.forEach((img) => {
        // Create wrapper for overflow/mask control
        const wrapper = document.createElement('div');
        wrapper.className = 'big-cat-reveal-wrapper';

        // Insert wrapper before image (with its <picture>, if it has one) and move it inside
        const whole = img.closest('picture') || img;
        whole.parentNode.insertBefore(wrapper, whole);
        wrapper.appendChild(whole);

        // Initial states: hide via vertical clip-path and slight scale
        gsap.set(wrapper, { autoAlpha: 1 });
    });

    // Each uncovered by movement alone while it settles from a slight zoom (workCardsAnimation.js), one just behind the other. Two to a
    // row on phones, each row its own trigger (the grid's top says nothing about where the lower ones are); else four, both rows
    // timed from the grid on computers.
    const imagesArray = Array.from(document.querySelectorAll('.big-cats-grid .big-cat-image'));
    const inRow = window.matchMedia('(max-width: 768px)').matches ? 2 : 4;
    imagesArray.forEach((img, i) => {
        const at = i % inRow, first = imagesArray[i - at].closest('.big-cat-reveal-wrapper');
        const when = inRow === 2 || FILMED ? { trigger: first, start: 'top 85%', end: 'top 35%', scrub: 0.8 }
            : i < 4 ? { trigger: '.big-cats-grid', start: 'top 75%', end: 'top 15%', scrub: 1 }
            : { trigger: '.big-cats-grid', start: 'top 45%', end: 'top -25%', scrub: 0.8 };
        uncover(img.closest('picture') || img, { ...when, scale: 1.12, stagger: 0.08 * at });
    });

    // Ensure ScrollTrigger calculates after DOM mutations
    ScrollTrigger.refresh();
}

// Wait for DOM and smooth scroll to be ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        // Small delay to ensure smooth scroll is initialized
        afterLogo(initBigCatsReveal, 100);
    });
} else {
    afterLogo(initBigCatsReveal, 100);
}

export { initBigCatsReveal };
