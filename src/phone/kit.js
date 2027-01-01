// The phones' footage and how they frame it (scene.js; tablets have their own: tablet/kit.js). `upright` is the way the screen is held.
import film from '../assets/phone/head.mp4';
import film264 from '../assets/phone/head-h264.mp4';
import first from '../assets/phone/head-first.webp';
import lids from '../assets/phone/head-lids.webp';
import wide from '../assets/phone/head-wide.webp';
import level from '../assets/phone/head-unlit.webp';
import levelWide from '../assets/phone/head-unlit-wide.webp';
import down from '../assets/phone/head-unlit-down.webp';
import downWide from '../assets/phone/head-unlit-down-wide.webp';
import rise from '../assets/phone/head-rise.mp4';
import rise264 from '../assets/phone/head-rise-h264.mp4';
import riseWide from '../assets/phone/head-rise-wide.mp4';
import riseWide264 from '../assets/phone/head-rise-wide-h264.mp4';
import rooms from '../assets/phone/rooms.webp';
import meta from '../assets/phone/head.json';
import { overhang } from './edges.js';

export const PHONE_KIT = {
  meta, first, lids, overhang,
  /** No fades along the screen's edges: the page runs right up to them (edges.js). */
  clearEdges: true,
  film: [film, film264],
  /** Whether the loop plays; where it doesn't, the still picture stands. */
  moves: (upright) => upright,
  still: wide,
  rooms: () => rooms,
  level: (upright) => (upright ? level : levelWide),
  down: (upright) => (upright ? down : downWide),
  rise: (upright) => (upright ? [rise, rise264] : [riseWide, riseWide264]),
  /** The scene's units the screen shows (main.js updateOrthoFrustum), from which up, on a canvas so many screens tall: a little more
   *  than one upright, so Safari's bars sliding away uncover more of it. */
  view: (upright) => (upright ? { span: 48, low: -5.5, tall: 1.15 } : { span: 32, low: 1, tall: 1 }),
  /** The film has his eyes this far left of the middle (its units): he is moved back. */
  centre: 0.11,
  /** At Contact the head stands large under LET'S TALK and leaves with the page (else: it stays beside the form to the page's end). */
  stage: () => true,
  // Pixels per CSS pixel. The first that keeps up is kept (scene.js, watch).
  densities: [2, 1.6, 1.25],
  // Section 2's words come in as on a computer (moltenWords.js). Tried on an iPhone 15 Pro: no more late frames than with still ones.
  molten: true,
};
