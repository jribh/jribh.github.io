import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { uncover } from './workCardsAnimation.js';
import { FILMED } from './layout.js';

gsap.registerPlugin(ScrollTrigger);

/**
 * Big Cats Image Reveal Animation
 * 
 * Wraps each image in a container with overflow hidden,
 * then reveals the image by animating a vertical mask using clip-path.
 * The animation triggers when scrolling into view with a stagger effect.
 */


// Get scroller element for ScrollTrigger
const getScroller = () => {
    // Check if smooth scroll is actually active (not just if the instance exists)
    return (window.smoothScroll && window.smoothScroll.isRunning) ? '#content' : window;
};

// One row's scrubbed reveal: uncovered from the bottom while settling from a slight zoom
function revealRow(row, scrollTrigger) {
    const stagger = { each: 0.08, from: 'start' };
    gsap.timeline({
        defaults: { ease: 'power3.out' },
        scrollTrigger: {
            scroller: getScroller(),
            invalidateOnRefresh: true,
            // markers: true,
            ...scrollTrigger,
        },
    })
        .to(row, { clipPath: 'inset(0% 0% 0% 0%)', webkitClipPath: 'inset(0% 0% 0% 0%)', duration: 1, stagger }, 0)
        .to(row, { scale: 1, duration: 1.1, ease: 'power2.out', stagger }, 0);
}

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

        // Insert wrapper before image and move image inside
        img.parentNode.insertBefore(wrapper, img);
        wrapper.appendChild(img);

        // Initial states: hide via vertical clip-path and slight scale
        gsap.set(wrapper, { autoAlpha: 1 });
        if (FILMED) return;
        gsap.set(img, {
            clipPath: 'inset(100% 0% 0% 0%)', // hidden from bottom
            // webkitClipPath for Safari fallback
            webkitClipPath: 'inset(100% 0% 0% 0%)',
            scale: 1.12,
        });

    });

    // Build separate scrubbed timelines for each row
    const imagesArray = Array.from(document.querySelectorAll('.big-cats-grid .big-cat-image'));

    if (FILMED) { // each uncovered by movement alone (workCardsAnimation.js), row by row: two to a row, four on tablets
        const row = window.matchMedia('(max-width: 768px)').matches ? 2 : 4;
        imagesArray.forEach((img, i) => uncover(img, { trigger: imagesArray[i - i % row].closest('.big-cat-reveal-wrapper'), start: 'top 85%', end: 'top 35%', scrub: 0.8, scale: 1.12, stagger: 0.08 * (i % row) }));
        ScrollTrigger.refresh();
        return;
    }

    // Detect if we're in mobile layout (768px and below)
    const isMobile = window.matchMedia('(max-width: 768px)').matches;

    if (isMobile) {
        // Mobile: 2 images per row, 4 rows. Each row is its own trigger (as the stacked Work cards are):
        // the grid's top says nothing about where the lower rows are.
        for (let i = 0; i < imagesArray.length; i += 2) {
            const row = imagesArray.slice(i, i + 2);
            revealRow(row, { trigger: row[0].parentNode, start: 'top 85%', end: 'top 35%', scrub: 0.8 });
        }
    } else {
        // Desktop: 4 images per row, 2 rows, both timed from the grid
        const trigger = '.big-cats-grid';
        revealRow(imagesArray.slice(0, 4), { trigger, start: 'top 75%', end: 'top 15%', scrub: 1 });
        revealRow(imagesArray.slice(4, 8), { trigger, start: 'top 45%', end: 'top -25%', scrub: 0.8 });
    }

    // Ensure ScrollTrigger calculates after DOM mutations
    ScrollTrigger.refresh();
}

// Wait for DOM and smooth scroll to be ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        // Small delay to ensure smooth scroll is initialized
        setTimeout(initBigCatsReveal, 100);
    });
} else {
    setTimeout(initBigCatsReveal, 100);
}

export { initBigCatsReveal };
