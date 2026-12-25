import { gsap } from 'gsap';
import beyondSvgUrl from 'url:./assets/beyond_svg.svg';
import prettySvgUrl from 'url:./assets/pretty_svg.svg';
import beyondBaseUrl from 'url:./assets/beyond_base.svg';
import prettyBaseUrl from 'url:./assets/pretty_base.svg';
import { COVER, FILMED } from './layout.js';


// ============================================================================
// CONFIGURABLE ANIMATION PARAMETERS
// Change these values to adjust letter animation timing (in seconds)
// Speed increased by 50% (all durations and delays divided by 1.5)
// ============================================================================

const BEYOND_ANIMATION_CONFIG = {
  // Loop interval (yoyo forward and reverse, no gap)
  loopInterval: 0,
  
  // Individual letter/path animation durations and start delays
  paths: {
    b_left: {
      duration: 0.667,
      delay: 0
    },
    b_right: {
      duration: 0.933,
      delay: 0.133
    },
    e_left: {
      duration: 1.2,
      delay: 0.267
    },
    e_middle: {
      duration: 0.267,
      delay: 0.8
    },
    y: {
      duration: 1.333,
      delay: 0.4
    },
    o_left: {
      duration: 1.067,
      delay: 0.533
    },
    o_right: {
      duration: 1.067,
      delay: 0.667
    },
    n: {
      duration: 1.333,
      delay: 0.8
    },
    d_left: {
      duration: 1.067,
      delay: 0.933
    },
    d_right: {
      duration: 0.933,
      delay: 1.067
    }
  }
};

const PRETTY_ANIMATION_CONFIG = {
  // Loop interval (yoyo forward and reverse, no gap)
  loopInterval: 0,
  
  // Individual path animation durations and start delays
  paths: {
    p_left: {
      duration: 1.067,
      delay: 0.6
    },
    p_right: {
      duration: 0.667,
      delay: 0.733
    },
    r_left: {
      duration: 1.067,
      delay: 0.8
    },
    r_right: {
      duration: 1.2,
      delay: 0.933
    },
    e_left: {
      duration: 1.2,
      delay: 1.067
    },
    e_middle: {
      duration: 0.267,
      delay: 1.6
    },
    t_1: {
      duration: 1.067,
      delay: 1.2
    },
    t_2: {
      duration: 1.067,
      delay: 1.333
    },
    y: {
      duration: 1.333,
      delay: 1.467
    }
  }
};

// Export config for easy runtime tweaking via console
window.BEYOND_ANIMATION_CONFIG = BEYOND_ANIMATION_CONFIG;
window.PRETTY_ANIMATION_CONFIG = PRETTY_ANIMATION_CONFIG;

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
// On phones and portrait tablets the words are already drawn: they come up from behind the head, which would hide the
// drawing. On wider screens they draw themselves as they scroll in.
const STATIC = FILMED ? { matches: true } : COVER;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Load SVG from URL
async function loadSVG(url) {
  const response = await fetch(url);
  const text = await response.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'image/svg+xml');
  return doc.querySelector('svg');
}

async function initBeyondAnimation() {
  try {
    // Wait for container to exist in DOM
    const waitForContainer = () => {
      return new Promise(resolve => {
        const check = () => {
          const container = document.querySelector('#beyond-pretty-container');
          if (container) {
            resolve(container);
          } else {
            requestAnimationFrame(check);
          }
        };
        check();
      });
    };

    const container = await waitForContainer();
    
    // Load all SVGs from assets
    const [beyondSvg, prettySvg, beyondBaseSvg, prettyBaseSvg] = await Promise.all([
      loadSVG(beyondSvgUrl),
      loadSVG(prettySvgUrl),
      loadSVG(beyondBaseUrl),
      loadSVG(prettyBaseUrl)
    ]);

    // Create unique IDs for masks to avoid conflicts
    const beyondMaskId = 'beyond-mask-' + Math.random().toString(36).substr(2, 9);
    const prettyMaskId = 'pretty-mask-' + Math.random().toString(36).substr(2, 9);

    // Set up BEYOND: Create mask from path SVG and apply to base SVG
    beyondSvg.setAttribute('id', beyondMaskId);
    beyondSvg.style.position = 'absolute';
    beyondSvg.style.width = '0';
    beyondSvg.style.height = '0';
    beyondSvg.style.opacity = '0';
    beyondSvg.style.pointerEvents = 'none';
    
    // Convert the path SVG into a mask element
    const beyondMaskElement = document.createElementNS('http://www.w3.org/2000/svg', 'mask');
    beyondMaskElement.setAttribute('id', beyondMaskId);
    const beyondMaskGroup = beyondSvg.querySelector('#beyond_svg');
    if (beyondMaskGroup) {
      // Clone all paths into the mask and set them to white (visible in mask)
      Array.from(beyondMaskGroup.children).forEach(path => {
        const maskPath = path.cloneNode(true);
        maskPath.setAttribute('stroke', 'white');
        maskPath.setAttribute('fill', 'none');
        beyondMaskElement.appendChild(maskPath);
      });
    }

    // Add mask to base SVG's defs
    let beyondDefs = beyondBaseSvg.querySelector('defs');
    if (!beyondDefs) {
      beyondDefs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      beyondBaseSvg.insertBefore(beyondDefs, beyondBaseSvg.firstChild);
    }
    beyondDefs.appendChild(beyondMaskElement);

    // Update Beyond gradient colors to match Figma design
    const beyondGradientStops = beyondBaseSvg.querySelectorAll('linearGradient stop');
    beyondGradientStops.forEach(stop => {
      const offset = stop.getAttribute('offset');
      if (offset === '0') {
        stop.setAttribute('stop-color', '#8A2118'); // Dark red at top-left
      } else if (offset === '1') {
        stop.setAttribute('stop-color', '#D64A3E'); // Lighter red at bottom-right
      }
    });

    // Apply mask to base SVG content
    const beyondBaseGroup = beyondBaseSvg.querySelector('#beyond_base');
    if (beyondBaseGroup) {
      beyondBaseGroup.setAttribute('mask', `url(#${beyondMaskId})`);
    }

    // Set up PRETTY: Create mask from path SVG and apply to base SVG
    prettySvg.setAttribute('id', prettyMaskId);
    prettySvg.style.position = 'absolute';
    prettySvg.style.width = '0';
    prettySvg.style.height = '0';
    prettySvg.style.opacity = '0';
    prettySvg.style.pointerEvents = 'none';
    
    // Convert the path SVG into a mask element
    const prettyMaskElement = document.createElementNS('http://www.w3.org/2000/svg', 'mask');
    prettyMaskElement.setAttribute('id', prettyMaskId);
    const prettyMaskGroup = prettySvg.querySelector('#pretty_svg');
    if (prettyMaskGroup) {
      // Clone all paths into the mask and set them to white (visible in mask)
      Array.from(prettyMaskGroup.children).forEach(path => {
        const maskPath = path.cloneNode(true);
        maskPath.setAttribute('stroke', 'white');
        maskPath.setAttribute('fill', 'none');
        prettyMaskElement.appendChild(maskPath);
      });
    }

    // Add mask to base SVG's defs
    let prettyDefs = prettyBaseSvg.querySelector('defs');
    if (!prettyDefs) {
      prettyDefs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      prettyBaseSvg.insertBefore(prettyDefs, prettyBaseSvg.firstChild);
    }
    prettyDefs.appendChild(prettyMaskElement);

    // Update Pretty gradient colors to match Figma design
    const prettyGradientStops = prettyBaseSvg.querySelectorAll('linearGradient stop');
    prettyGradientStops.forEach(stop => {
      const offset = stop.getAttribute('offset');
      if (offset === '0') {
        stop.setAttribute('stop-color', '#F56A62'); // Coral pink at top-left
      } else if (offset === '1') {
        stop.setAttribute('stop-color', '#FFA2AB'); // Light pink at bottom-right
      }
    });

    // Apply mask to base SVG content
    const prettyBaseGroup = prettyBaseSvg.querySelector('#pretty_base');
    if (prettyBaseGroup) {
      prettyBaseGroup.setAttribute('mask', `url(#${prettyMaskId})`);
    }

    // Add classes to base SVGs (these are what will be visible)
    beyondBaseSvg.classList.add('beyond-svg');
    prettyBaseSvg.classList.add('pretty-svg');

    // Append base SVGs to container. Side by side, the words are shown in the 3D scene (sceneText.js), which copies
    // them from here; in the phone layout, or without WebGL, these are what's seen.
    const sharpLayer = document.createElement('div');
    sharpLayer.className = 'bp-layer bp-layer--sharp';
    sharpLayer.append(beyondBaseSvg, prettyBaseSvg);
    container.appendChild(sharpLayer);

    // ------------------------------------------------------------------
    // Scroll-built: the words draw themselves as section 2 scrolls into view and undraw on the way back.
    // Each stroke keeps its place in the old timed sequence (BEYOND first, PRETTY overlapping), mapped onto
    // scroll progress. The gradients slide into place with it, and the tagline appears at ~90%.
    // ------------------------------------------------------------------
    const collect = (mask, ids) => Object.fromEntries(ids.map((id) => [id, mask.querySelector('#' + id)]));
    const beyondPaths = collect(beyondMaskElement, ['b_left', 'b_right', 'e_left', 'e_middle', 'y', 'o_left', 'o_right', 'n', 'd_left', 'd_right']);
    const prettyPaths = collect(prettyMaskElement, ['p_left', 'p_right', 'r_left', 'r_right', 'e_left', 'e_middle', 't_1', 't_2', 'y']);

    const strokes = [];
    const addStrokes = (paths, cfg, svg) => {
      Object.entries(paths).forEach(([key, path]) => {
        if (!path || !cfg[key]) return;
        const length = path.getTotalLength();
        path.style.strokeDasharray = length;
        path.style.strokeDashoffset = length;
        path.style.fill = 'none';
        path.style.stroke = 'white';
        path.style.strokeWidth = '30';
        strokes.push({ path, length, svg, delay: cfg[key].delay, duration: cfg[key].duration, shown: -1 });
      });
    };
    addStrokes(beyondPaths, BEYOND_ANIMATION_CONFIG.paths, beyondBaseSvg);
    addStrokes(prettyPaths, PRETTY_ANIMATION_CONFIG.paths, prettyBaseSvg);

    const total = Math.max(...strokes.map((t) => t.delay + t.duration));

    // Gradients: slide each along its own direction, from "mostly the darker colour" to where Figma has it.
    const gradients = [...beyondBaseSvg.querySelectorAll('linearGradient'), ...prettyBaseSvg.querySelectorAll('linearGradient')].map((g) => {
      const v = ['x1', 'y1', 'x2', 'y2'].map((k) => parseFloat(g.getAttribute(k)) || 0);
      return { g, v };
    });
    const GRADIENT_SHIFT = 0.7;

    const tagline = document.querySelector('.content-section[data-section="2"] .section-tagline');
    if (tagline) gsap.set(tagline, { autoAlpha: 0, y: 24 });
    let taglineShown = false;
    const showTagline = (show) => {
      if (!tagline || show === taglineShown) return;
      taglineShown = show;
      if (FILMED) { gsap.set(tagline, { autoAlpha: 1, y: 0 }); return; }
      gsap.to(tagline, show
        ? { autoAlpha: 1, y: 0, duration: 1.1, ease: 'expo.out', overwrite: 'auto' }
        : { autoAlpha: 0, y: 24, duration: 0.5, ease: 'power2.in', overwrite: 'auto' });
    };


    // p: drawing progress; reveal: the tagline's own progress (it keeps its original timing).
    const render = (p, reveal = p) => {
      const t = p * total;
      for (const s of strokes) {
        const local = easeInOut(clamp01((t - s.delay) / s.duration));
        if (local === s.shown) continue;
        s.shown = local;
        s.path.style.strokeDashoffset = String(s.length * (1 - local));
        s.svg.__strokes = (s.svg.__strokes || 0) + 1;
      }
      const k = (1 - p) * GRADIENT_SHIFT;
      for (const { g, v } of gradients) {
        const dx = (v[2] - v[0]) * k, dy = (v[3] - v[1]) * k;
        g.setAttribute('x1', v[0] + dx); g.setAttribute('y1', v[1] + dy);
        g.setAttribute('x2', v[2] + dx); g.setAttribute('y2', v[3] + dy);
      }
      // The 3D scene's copies redraw (sceneText.js): __strokes when a word's own strokes have moved, __drawn with its colours too.
      beyondBaseSvg.__drawn = (beyondBaseSvg.__drawn || 0) + 1;
      prettyBaseSvg.__drawn = (prettyBaseSvg.__drawn || 0) + 1;
      // A light fade at the very start, so the first strokes don't pop.
      container.style.opacity = String(clamp01(p * 6));
      if (reveal >= 0.9) showTagline(true);
      else if (reveal < 0.84) showTagline(false);
    };

    const getY = () => {
      const ss = window.smoothScroll;
      if (ss && !ss.isTouchDevice && typeof ss.scrollCurrent === 'number') return ss.scrollCurrent;
      return window.scrollY || 0;
    };
    const topOf = (node) => { let y = 0; for (let n = node; n; n = n.offsetParent) y += n.offsetTop || 0; return y; };

    // Built from when the words' centre is near the bottom of the screen until the section is in place. (They
    // blur away as they leave through the top in the 3D scene, sceneText.js.)
    // Where the words are, read from layout at most every half second: between other scripts' changes to the page,
    // each read made the browser lay it out again in the middle of the frame.
    let place = null;
    const placeOf = (vh) => {
      const now = performance.now();
      if (!place || now - place.at > 500 || place.vh !== vh || place.w !== window.innerWidth) {
        place = { at: now, vh, w: window.innerWidth, top: topOf(container), h: container.offsetHeight };
      }
      return place;
    };

    let lastY = -1, lastH = -1, lastP = -1, lastReveal = false;
    const tick = () => {
      requestAnimationFrame(tick);
      if (window.__projectOverlayOpen) return;
      if (STATIC.matches) {
        if (lastP !== 1) { lastP = 1; lastY = -1; lastReveal = true; render(1, 1); }
        return;
      }
      const y = getY(), vh = window.innerHeight;
      if (y === lastY && vh === lastH) return;
      lastY = y; lastH = vh;
      const { top, h } = placeOf(vh);
      const centre = top - y + h / 2;
      // The drawing slows a little as it completes (a gentle logarithmic curve): the first strokes lead, the
      // rest keep pace with the scroll, and the words are whole by the time the section is in place.
      const q = clamp01((vh * 0.98 - centre) / (vh * 0.52));
      const p = REDUCED.matches ? 1 : Math.log1p(2 * q) / Math.log(3);
      const reveal = clamp01((vh * 0.98 - centre) / (vh * 0.42));
      if (Math.abs(p - lastP) < 0.0005 && (reveal >= 0.9) === lastReveal) return;
      lastP = p;
      lastReveal = reveal >= 0.9;
      render(p, reveal);
    };
    if (STATIC.matches) { lastP = 1; lastReveal = true; render(1, 1); } else render(0);
    if (!FILMED) requestAnimationFrame(tick);

    window.beyondAnimationControls = { render };

  } catch (error) {
    console.error('Error loading beyond/pretty SVG animations:', error);
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBeyondAnimation);
} else {
  initBeyondAnimation();
}
